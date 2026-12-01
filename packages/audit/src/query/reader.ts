/**
 * Consultation de la piste d'audit (M0-19 ; M0 §7.1.4, §7.2 ; REQ-M0-019, REQ-M0-021,
 * REQ-M0-023, REQ-M0-060) : pagination par curseur (`seq`), filtres `AuditQuery`, historique d'une
 * entité, journal des connexions (`auth_events`).
 *
 * Les vues ne contiennent jamais de PII : toute valeur située sous un chemin PII du type d'entité,
 * ou qui contient une enveloppe chiffrée, est remplacée par `«masqué»` (le démasquage passe par
 * `POST /pii/unmask`, audité `view_pii`).
 *
 * @packageDocumentation
 */
import {
  AUTH_EVENT_TYPES,
  BiovigilError,
  MASKED_VALUE,
  MAX_PAGE_LIMIT,
  auditQuerySchema,
  type AuditEventView,
  type AuditQuery,
  type AuthzService,
  type EntityRef,
  type IsoInstant,
  type JsonValue,
  type Page,
  type PageRequest,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { getAt, isPiiEnvelope, isUnderAny, type SqlClient } from '@biovigil/security';
import { withAuditInternalTypes, type EntityTypeResolver } from '../record/entity-types.js';
import { AUDIT_METADATA_KEY } from '../record/recorder.js';
import { AUDIT_ROW_COLUMNS, fromRow, type AuditRow, type StoredAuditEvent } from './rows.js';

/** Nom affiché d'un acteur (annuaire) ; défaut : `acteur <8 premiers caractères>`. */
export type DisplayNameResolver = (actorId: UUID) => string | Promise<string>;

/** Dépendances de la consultation. */
export interface AuditReaderDeps {
  db: SqlClient;
  authz: AuthzService;
  entityTypes: EntityTypeResolver;
  displayName?: DisplayNameResolver;
}

/** Vue d'une connexion (`GET /auth-events`, sans adresse IP ni agent utilisateur). */
export interface AuthEventView {
  id: string;
  at: IsoInstant;
  type: (typeof AUTH_EVENT_TYPES)[number];
  userId?: UUID;
  sessionId?: string;
  sessionDurationSec?: number;
}

/** Filtre du journal des connexions. */
export interface AuthEventQuery {
  userId?: UUID;
  types?: AuthEventView['type'][];
  from?: IsoInstant;
  to?: IsoInstant;
}

function containsEnvelope(v: JsonValue | undefined): boolean {
  if (isPiiEnvelope(v)) return true;
  if (Array.isArray(v)) return v.some(containsEnvelope);
  if (v !== null && typeof v === 'object') return Object.values(v).some(containsEnvelope);
  return false;
}

function parseCursor(cursor: string | undefined): bigint {
  if (cursor === undefined) return 0n;
  if (!/^\d{1,19}$/.test(cursor)) throw new BiovigilError('VALIDATION', 'errors.page.cursor');
  return BigInt(cursor);
}

function parseLimit(limit: number | undefined): number {
  const l = limit ?? 50;
  if (!Number.isInteger(l) || l < 1 || l > MAX_PAGE_LIMIT) {
    throw new BiovigilError('VALIDATION', 'errors.page.limit');
  }
  return l;
}

/** Construction d'une clause WHERE paramétrée. */
class Where {
  readonly clauses: string[] = [];
  readonly values: unknown[] = [];
  add(sql: (p: string) => string, value: unknown): void {
    this.values.push(value);
    this.clauses.push(sql(`$${this.values.length}`));
  }
  toSql(): string {
    return this.clauses.length ? `WHERE ${this.clauses.join(' AND ')}` : '';
  }
}

/** Lecture de la piste d'audit. */
export class AuditReader {
  private readonly entityTypes: EntityTypeResolver;

  constructor(private readonly deps: AuditReaderDeps) {
    this.entityTypes = withAuditInternalTypes(deps.entityTypes);
  }

  /** Vue sans PII d'un événement. */
  async toView(e: StoredAuditEvent): Promise<AuditEventView> {
    const pii = this.entityTypes.get(e.module, e.entityType)?.piiPaths ?? [];
    const business = (v: JsonValue | null): JsonValue | null => {
      if (v === null || typeof v !== 'object' || Array.isArray(v) || !(AUDIT_METADATA_KEY in v)) {
        return v;
      }
      return Object.fromEntries(Object.entries(v).filter(([k]) => k !== AUDIT_METADATA_KEY));
    };
    const before = business(e.before);
    const after = business(e.after);
    // Forme 2 : colonne `metadata` ; forme 1 : clé réservée `$metadata` de `after`.
    const legacy =
      e.after !== null && typeof e.after === 'object' && !Array.isArray(e.after)
        ? e.after[AUDIT_METADATA_KEY]
        : undefined;
    const metadata =
      e.metadata ??
      (legacy !== null && typeof legacy === 'object' && !Array.isArray(legacy)
        ? (legacy as Record<string, JsonValue>)
        : null);
    const valueAt = (v: JsonValue | null, path: string): JsonValue | typeof MASKED_VALUE => {
      if (isUnderAny(path, pii)) return MASKED_VALUE;
      const x = getAt(v, path);
      if (containsEnvelope(x)) return MASKED_VALUE;
      // Une enveloppe plus haut dans l'arbre masque aussi la feuille.
      const segs = path.split('.');
      for (let i = 1; i < segs.length; i++) {
        if (isPiiEnvelope(getAt(v, segs.slice(0, i).join('.')))) return MASKED_VALUE;
      }
      return x ?? null;
    };
    const displayName =
      (await this.deps.displayName?.(e.actorId as UUID)) ?? `acteur ${e.actorId.slice(0, 8)}`;
    return {
      id: e.id,
      seq: e.seq.toString(),
      at: e.at,
      actor: { id: e.actorId as UUID, displayName, kind: e.actorType },
      action: e.action,
      entity: { module: e.module, type: e.entityType, id: e.entityId as UUID },
      changes: e.changedPaths.map((path) => ({
        path,
        before: valueAt(before, path),
        after: valueAt(after, path),
      })),
      ...(e.reason !== null ? { reason: e.reason } : {}),
      ...(e.approvedBy !== null ? { approvedBy: e.approvedBy as UUID } : {}),
      ...(metadata ? { metadata } : {}),
      hash: e.hash,
      prevHash: e.prevHash,
    };
  }

  private where(f: AuditQuery): Where {
    const w = new Where();
    if (f.entity) {
      w.add((p) => `a.module = ${p}::"ModuleCode"`, f.entity.module);
      w.add((p) => `a.entity_type = ${p}`, f.entity.type);
      w.add((p) => `a.entity_id = ${p}::uuid`, f.entity.id);
    }
    if (f.module) w.add((p) => `a.module = ${p}::"ModuleCode"`, f.module);
    if (f.actorId) w.add((p) => `a.actor_id = ${p}::uuid`, f.actorId);
    if (f.actions?.length) {
      w.add(
        (p) => `a.action IN (SELECT jsonb_array_elements_text(${p}::jsonb))`,
        JSON.stringify(f.actions),
      );
    }
    if (f.from) w.add((p) => `a.at >= ${p}::timestamptz`, f.from);
    if (f.to) w.add((p) => `a.at <= ${p}::timestamptz`, f.to);
    return w;
  }

  /** Page d'événements, par `seq` croissant (`core.audit.read`). */
  async query(
    ctx: RequestContext,
    filter: AuditQuery,
    page: PageRequest,
  ): Promise<Page<AuditEventView>> {
    const parsed = auditQuerySchema.safeParse(filter ?? {});
    if (!parsed.success) throw new BiovigilError('VALIDATION', 'errors.audit.bad_filter');
    const f = parsed.data as AuditQuery;
    await this.deps.authz.assert(
      ctx,
      'core.audit.read',
      f.entity ? { entity: f.entity } : undefined,
    );
    return this.list(f, page);
  }

  /** Page d'événements **sans contrôle d'accès** (l'appelant a déjà autorisé : export, tâches). */
  async list(filter: AuditQuery, page: PageRequest): Promise<Page<AuditEventView>> {
    const f = filter;
    const limit = parseLimit(page?.limit);
    const after = parseCursor(page?.cursor);
    const w = this.where(f);
    const countSql = `SELECT count(*)::text AS n FROM audit_events a ${w.toSql()}`;
    const [{ n } = { n: '0' }] = await this.deps.db.$queryRawUnsafe<{ n: string }[]>(
      countSql,
      ...w.values,
    );
    w.add((p) => `a.seq > ${p}::bigint`, after.toString());
    const rows = await this.deps.db.$queryRawUnsafe<AuditRow[]>(
      `SELECT ${AUDIT_ROW_COLUMNS} FROM audit_events a ${w.toSql()} ORDER BY a.seq LIMIT ${limit + 1}`,
      ...w.values,
    );
    const items = rows.slice(0, limit).map(fromRow);
    const last = items[items.length - 1];
    return {
      items: await Promise.all(items.map((e) => this.toView(e))),
      ...(rows.length > limit && last ? { nextCursor: last.seq.toString() } : {}),
      total: Number(n),
    };
  }

  /** Historique complet d'une entité, par `seq` croissant (REQ-M0-021). */
  async history(ctx: RequestContext, entity: EntityRef): Promise<AuditEventView[]> {
    await this.deps.authz.assert(ctx, 'core.audit.read', { entity });
    const w = this.where({ entity });
    const rows = await this.deps.db.$queryRawUnsafe<AuditRow[]>(
      `SELECT ${AUDIT_ROW_COLUMNS} FROM audit_events a ${w.toSql()} ORDER BY a.seq`,
      ...w.values,
    );
    return Promise.all(rows.map((r) => this.toView(fromRow(r))));
  }

  /** Journal des connexions (`core.audit.read`), par identifiant croissant (REQ-M0-015). */
  async authEvents(
    ctx: RequestContext,
    filter: AuthEventQuery,
    page: PageRequest,
  ): Promise<Page<AuthEventView>> {
    await this.deps.authz.assert(ctx, 'core.audit.read');
    const limit = parseLimit(page?.limit);
    const after = parseCursor(page?.cursor);
    const w = new Where();
    if (filter.userId) w.add((p) => `user_id = ${p}::uuid`, filter.userId);
    if (filter.types?.length) {
      for (const t of filter.types) {
        if (!(AUTH_EVENT_TYPES as readonly string[]).includes(t)) {
          throw new BiovigilError('VALIDATION', 'errors.audit.bad_filter');
        }
      }
      w.add(
        (p) => `type::text IN (SELECT jsonb_array_elements_text(${p}::jsonb))`,
        JSON.stringify(filter.types),
      );
    }
    if (filter.from) w.add((p) => `at >= ${p}::timestamptz`, filter.from);
    if (filter.to) w.add((p) => `at <= ${p}::timestamptz`, filter.to);
    const [{ n } = { n: '0' }] = await this.deps.db.$queryRawUnsafe<{ n: string }[]>(
      `SELECT count(*)::text AS n FROM auth_events ${w.toSql()}`,
      ...w.values,
    );
    w.add((p) => `id > ${p}::bigint`, after.toString());
    const rows = await this.deps.db.$queryRawUnsafe<
      {
        id: string;
        at: string;
        type: AuthEventView['type'];
        user_id: string | null;
        session_id: string | null;
        session_duration_sec: number | null;
      }[]
    >(
      `SELECT id::text AS id, to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
              type::text AS type, user_id::text AS user_id, session_id, session_duration_sec
         FROM auth_events ${w.toSql()} ORDER BY id LIMIT ${limit + 1}`,
      ...w.values,
    );
    const items: AuthEventView[] = rows.slice(0, limit).map((r) => ({
      id: r.id,
      at: r.at,
      type: r.type,
      ...(r.user_id ? { userId: r.user_id as UUID } : {}),
      ...(r.session_id ? { sessionId: r.session_id } : {}),
      ...(r.session_duration_sec !== null ? { sessionDurationSec: r.session_duration_sec } : {}),
    }));
    const last = items[items.length - 1];
    return {
      items,
      ...(rows.length > limit && last ? { nextCursor: last.id } : {}),
      total: Number(n),
    };
  }
}
