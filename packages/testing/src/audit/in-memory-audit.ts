/**
 * Simulacre de `AuditService` (M0 §5.1, §7.1.4) : piste d'audit en mémoire, ajout seulement,
 * **chaînée par hachage** selon l'algorithme du contrat :
 * `hash = SHA-256(prev_hash ‖ JCS({seq, at, actorType, actorId, onBehalfOfId, action, module,
 * entityType, entityId, before, after, changedPaths, reason, approvedBy, correlationId}))`,
 * premier `prev_hash` = 64 zéros, PII chiffrées (enveloppe `{$enc, kid}`) **avant** le hachage,
 * écriture sous un verrou équivalent à `pg_advisory_xact_lock(AUDIT_CHAIN_LOCK_KEY)`.
 *
 * Dans le JCS, `seq` est sérialisé en chaîne décimale et les champs absents valent `null`.
 *
 * @packageDocumentation
 */
import {
  AUDIT_ACTIONS,
  AUDIT_EXPORT_FORMATS,
  AUDIT_GENESIS_HASH,
  AUDIT_SCHEMA_VERSION,
  BiovigilError,
  MASKED_VALUE,
  MAX_PAGE_LIMIT,
  REASON_REQUIRED_ACTIONS,
  auditQuerySchema,
  entityRefSchema,
  isForbiddenPayloadField,
  isJsonValue,
  type AuditEventRef,
  type AuditEventView,
  type AuditExportFormat,
  type AuditQuery,
  type AuditRecordInput,
  type AuditService,
  type AuthzService,
  type ChainVerificationResult,
  type EntityRef,
  type JsonValue,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from '../core/clock.js';
import type { InMemoryEntityTypeRegistry } from '../core/entity-types.js';
import { uuidv7 } from '../core/ids.js';
import { canonicalize, sha256Hex } from '../core/jcs.js';
import { changedPaths as diffPaths, getAt, isUnderAny, mapAtPatterns } from '../core/json-paths.js';
import { AsyncMutex, type InMemoryTransactions } from '../core/transactions.js';
import type { FakePiiCrypto } from '../pii/fake-pii-crypto.js';

/** Événement d'audit tel que stocké (PII en enveloppe). */
export interface StoredAuditEvent {
  id: UUID;
  seq: bigint;
  at: string;
  actorType: 'user' | 'service' | 'system';
  actorId: UUID;
  onBehalfOfId: UUID | null;
  action: AuditRecordInput['action'];
  module: ModuleCode;
  entityType: string;
  entityId: UUID;
  before: JsonValue | null;
  after: JsonValue | null;
  changedPaths: string[];
  reason: string | null;
  approvedBy: UUID | null;
  correlationId: string;
  sessionId: string | null;
  metadata: Record<string, JsonValue> | null;
  /** Version de la forme canonique (`AUDIT_SCHEMA_VERSION` = 2 : `metadata` hachées). */
  schemaVersion: number;
  prevHash: string;
  hash: string;
}

/**
 * Calcule le hachage d'un événement (forme canonique du contrat, identique à `@biovigil/audit`) :
 * la forme 2 ajoute `schemaVersion: 2` et `metadata` ; la forme 1 (défaut) ne les couvre pas.
 */
export function computeAuditHash(
  e: Omit<StoredAuditEvent, 'hash' | 'id' | 'sessionId' | 'metadata' | 'schemaVersion'> & {
    schemaVersion?: number;
    metadata?: Record<string, JsonValue> | null;
  },
): string {
  const v2 = (e.schemaVersion ?? 1) >= 2;
  const material = canonicalize({
    ...(v2 ? { schemaVersion: 2, metadata: e.metadata ?? null } : {}),
    seq: e.seq.toString(),
    at: e.at,
    actorType: e.actorType,
    actorId: e.actorId,
    onBehalfOfId: e.onBehalfOfId,
    action: e.action,
    module: e.module,
    entityType: e.entityType,
    entityId: e.entityId,
    before: e.before,
    after: e.after,
    changedPaths: e.changedPaths,
    reason: e.reason,
    approvedBy: e.approvedBy,
    correlationId: e.correlationId,
  });
  return sha256Hex(e.prevHash + material);
}

/** Dépendances du simulacre d'audit. */
export interface InMemoryAuditDeps {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  entityTypes: InMemoryEntityTypeRegistry;
  pii: FakePiiCrypto;
  authz: () => AuthzService;
  /** Nom affiché d'un acteur (annuaire synthétique). */
  displayName?: (actorId: UUID) => string;
}

function forbiddenKeys(value: JsonValue, path = '$'): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => forbiddenKeys(v, `${path}[${i}]`));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [
      ...(isForbiddenPayloadField(k) ? [`${path}.${k}`] : []),
      ...forbiddenKeys(v, `${path}.${k}`),
    ]);
  }
  return [];
}

/** Simulacre de la piste d'audit. */
export class InMemoryAuditService implements AuditService {
  private readonly events: StoredAuditEvent[] = [];
  private readonly lock = new AsyncMutex();
  private readonly exports = new Map<UUID, { format: AuditExportFormat; content: string }>();

  constructor(private readonly deps: InMemoryAuditDeps) {}

  async record(
    ctx: RequestContext & { tx: TxClient },
    input: AuditRecordInput,
  ): Promise<AuditEventRef> {
    if (!ctx?.tx) {
      throw new BiovigilError('INVALID_STATE', 'errors.audit.transaction_required');
    }
    if (!(AUDIT_ACTIONS as readonly string[]).includes(input.action)) {
      throw new BiovigilError('VALIDATION', 'errors.audit.unknown_action');
    }
    const entity = entityRefSchema.parse(input.entity) as EntityRef;
    const def = this.deps.entityTypes.resolve(entity);
    const reason = input.reason?.trim() ? input.reason.trim() : null;
    if (def.regulated && REASON_REQUIRED_ACTIONS.includes(input.action) && !reason) {
      throw new BiovigilError('REASON_REQUIRED', 'errors.audit.reason_required', {
        action: input.action,
        entityType: entity.type,
      });
    }
    for (const v of [input.before, input.after]) {
      if (v !== undefined && v !== null && !isJsonValue(v)) {
        throw new BiovigilError('VALIDATION', 'errors.audit.not_json');
      }
    }
    let metadata: Record<string, JsonValue> | null = null;
    if (input.metadata !== undefined) {
      if (!isJsonValue(input.metadata))
        throw new BiovigilError('VALIDATION', 'errors.audit.not_json');
      const bad = forbiddenKeys(input.metadata);
      if (bad.length > 0) {
        // Seuls les chemins sont renvoyés, jamais les valeurs.
        throw new BiovigilError('VALIDATION', 'errors.audit.metadata_pii', { paths: bad });
      }
      metadata = input.metadata;
    }
    const changed = diffPaths(input.before ?? null, input.after ?? null);
    const seal = (v: JsonValue | null | undefined) =>
      mapAtPatterns(
        v,
        def.piiPaths,
        async (x) => (await this.deps.pii.envelope(entity, x)) as unknown as JsonValue,
      );
    const before = await seal(input.before);
    const after = await seal(input.after);

    return this.deps.transactions.withXactLock(ctx.tx, this.lock, () => {
      const prev = this.events[this.events.length - 1];
      const base = {
        seq: (prev?.seq ?? 0n) + 1n,
        at: this.deps.clock.nowIso(),
        actorType: ctx.actor.kind,
        actorId: ctx.actor.id,
        onBehalfOfId: ctx.actor.onBehalfOf ?? null,
        action: input.action,
        module: entity.module,
        entityType: entity.type,
        entityId: entity.id,
        before,
        after,
        changedPaths: changed,
        reason,
        approvedBy: input.approvedBy ?? null,
        correlationId: ctx.correlationId,
        prevHash: prev?.hash ?? AUDIT_GENESIS_HASH,
        schemaVersion: AUDIT_SCHEMA_VERSION,
        metadata,
      };
      const stored: StoredAuditEvent = Object.freeze({
        ...base,
        id: uuidv7(this.deps.clock.now()),
        sessionId: ctx.actor.sessionId ?? null,
        hash: computeAuditHash(base),
      }) as StoredAuditEvent;
      this.events.push(stored);
      this.deps.transactions.onRollback(ctx.tx, () => {
        const i = this.events.indexOf(stored);
        if (i >= 0) this.events.splice(i, 1);
      });
      return { id: stored.id, seq: stored.seq, hash: stored.hash, at: stored.at };
    });
  }

  private toView(e: StoredAuditEvent): AuditEventView {
    const def = this.deps.entityTypes.get(e.module, e.entityType);
    const pii = def?.piiPaths ?? [];
    const valueAt = (v: JsonValue | null, path: string) => {
      if (isUnderAny(path, pii)) return MASKED_VALUE;
      return getAt(v, path) ?? null;
    };
    return {
      id: e.id,
      seq: e.seq.toString(),
      at: e.at,
      actor: {
        id: e.actorId,
        displayName: this.deps.displayName?.(e.actorId) ?? `acteur ${e.actorId.slice(0, 8)}`,
        kind: e.actorType,
      },
      action: e.action,
      entity: { module: e.module, type: e.entityType, id: e.entityId },
      changes: e.changedPaths.map((path) => ({
        path,
        before: valueAt(e.before, path),
        after: valueAt(e.after, path),
      })),
      ...(e.reason !== null ? { reason: e.reason } : {}),
      ...(e.approvedBy !== null ? { approvedBy: e.approvedBy } : {}),
      ...(e.metadata ? { metadata: structuredClone(e.metadata) } : {}),
      hash: e.hash,
      prevHash: e.prevHash,
    };
  }

  private matches(e: StoredAuditEvent, f: AuditQuery): boolean {
    if (
      f.entity &&
      (e.module !== f.entity.module || e.entityType !== f.entity.type || e.entityId !== f.entity.id)
    ) {
      return false;
    }
    if (f.module && e.module !== f.module) return false;
    if (f.actorId && e.actorId !== f.actorId) return false;
    if (f.actions && !f.actions.includes(e.action)) return false;
    if (f.from && e.at < f.from) return false;
    if (f.to && e.at > f.to) return false;
    return true;
  }

  async query(
    ctx: RequestContext,
    filter: AuditQuery,
    page: PageRequest,
  ): Promise<Page<AuditEventView>> {
    await this.deps.authz().assert(ctx, 'core.audit.read');
    const f = auditQuerySchema.parse(filter) as AuditQuery;
    const limit = Math.min(page.limit ?? 50, MAX_PAGE_LIMIT);
    if (limit < 1) throw new BiovigilError('VALIDATION', 'errors.page.limit');
    const after =
      page.cursor !== undefined ? BigInt(/^\d+$/.test(page.cursor) ? page.cursor : '-1') : 0n;
    if (after < 0n) throw new BiovigilError('VALIDATION', 'errors.page.cursor');
    const all = this.events.filter((e) => this.matches(e, f));
    const rest = all.filter((e) => e.seq > after);
    const items = rest.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items: items.map((e) => this.toView(e)),
      ...(rest.length > limit && last ? { nextCursor: last.seq.toString() } : {}),
      total: all.length,
    };
  }

  async history(ctx: RequestContext, entity: EntityRef): Promise<AuditEventView[]> {
    await this.deps.authz().assert(ctx, 'core.audit.read', { entity });
    return this.events.filter((e) => this.matches(e, { entity })).map((e) => this.toView(e));
  }

  async verifyChain(
    range: { fromSeq?: bigint; toSeq?: bigint } = {},
  ): Promise<ChainVerificationResult> {
    const from = range.fromSeq ?? 1n;
    const to = range.toSeq ?? this.events[this.events.length - 1]?.seq ?? 0n;
    let expectedPrev = AUDIT_GENESIS_HASH;
    let expectedSeq = 1n;
    let firstBroken: bigint | undefined;
    for (const e of this.events) {
      if (e.seq > to) break;
      const ok =
        e.seq === expectedSeq && e.prevHash === expectedPrev && computeAuditHash(e) === e.hash;
      if (!ok && e.seq >= from && firstBroken === undefined) firstBroken = e.seq;
      expectedPrev = e.hash;
      expectedSeq = e.seq + 1n;
    }
    return {
      ok: firstBroken === undefined,
      checkedFrom: (this.events.length === 0 ? 0n : from).toString(),
      checkedTo: to.toString(),
      ...(firstBroken !== undefined ? { firstBrokenSeq: firstBroken.toString() } : {}),
      anchorsMatched: 0,
    };
  }

  async exportForInspection(
    ctx: RequestContext,
    filter: AuditQuery,
    format: AuditExportFormat,
  ): Promise<{ exportId: UUID }> {
    await this.deps.authz().assert(ctx, 'core.audit.export');
    if (!(AUDIT_EXPORT_FORMATS as readonly string[]).includes(format)) {
      throw new BiovigilError('VALIDATION', 'errors.audit.export_format');
    }
    const f = auditQuerySchema.parse(filter) as AuditQuery;
    const views = this.events.filter((e) => this.matches(e, f)).map((e) => this.toView(e));
    const exportId = uuidv7(this.deps.clock.now());
    const content =
      format === 'csv'
        ? [
            'seq,at,actorId,action,module,entityType,entityId,hash',
            ...views.map((v) =>
              [
                v.seq,
                v.at,
                v.actor.id,
                v.action,
                v.entity.module,
                v.entity.type,
                v.entity.id,
                v.hash,
              ].join(','),
            ),
          ].join('\n')
        : views.map((v) => JSON.stringify(v)).join('\n');
    await this.deps.transactions.run(ctx, (tctx) =>
      this.record(tctx, {
        action: 'export',
        entity: { module: 'm0', type: 'audit_export', id: exportId },
        metadata: { format, count: views.length },
      }),
    );
    this.exports.set(exportId, { format, content });
    return { exportId };
  }

  // ───────── Outils réservés aux tests (hors contrat) ─────────

  /** Contenu d'un export d'inspection (PDF simulé par du JSON Lines). */
  getExport(exportId: UUID): { format: AuditExportFormat; content: string } | undefined {
    return this.exports.get(exportId);
  }

  /** Événements stockés (lecture seule, PII en enveloppe). */
  all(): readonly StoredAuditEvent[] {
    return this.events;
  }

  /**
   * Altère un événement stocké pour vérifier que `verifyChain` détecte la rupture. Réservé aux
   * tests : la base réelle l'interdit (déclencheur d'ajout seulement).
   */
  tamperForTest(seq: bigint, patch: Partial<Omit<StoredAuditEvent, 'seq'>>): void {
    const i = this.events.findIndex((e) => e.seq === seq);
    const current = this.events[i];
    if (!current) throw new Error(`aucun événement ${seq}`);
    this.events[i] = Object.freeze({ ...current, ...patch }) as StoredAuditEvent;
  }
}
