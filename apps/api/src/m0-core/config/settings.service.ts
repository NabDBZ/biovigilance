/**
 * `SettingsService` réel (M0 §7.1.12 ; lot M0-50 ; REQ-M0-003, REQ-M0-005) sur PostgreSQL :
 * paramètres typés (`settings`), flags (`feature_flags`) et demandes de changement à **deux
 * personnes** (`config_change_requests`).
 *
 * - `flag(key)` : valeur approuvée en base, sinon **valeur prudente déclarée au manifeste** du
 *   module (`featureFlags[].prudentDefault`, INT-15), sinon valeur prudente de M0.
 * - `proposeChange` : la demande est enregistrée et auditée ; rien n'est appliqué.
 * - `approveChange` : une seconde personne (flag `sod.requester_cannot_approve`, prudent : vrai)
 *   applique la valeur dans la même transaction que l'audit `config_change` (avant/après) et
 *   l'événement `core.config.changed`.
 *
 * Les jours fériés (`holiday`) ont leur propre approbation (`HolidayCalendarService`) ; les
 * autres natures (rôles, conservation, gabarits) sont enregistrées ici mais appliquées par leurs
 * lots : leur approbation est refusée tant qu'aucun applicateur n'est branché (valeur prudente).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  configChangeInputSchema,
  coreConfigChanged,
  type AuditService,
  type AuthzService,
  type BiovigilModuleManifest,
  type ConfigChangeTargetKind,
  type EventBus,
  type FeatureFlagDef,
  type JsonValue,
  type ModuleCode,
  type RequestContext,
  type SettingsRegistry,
  type SettingsService,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { ConfigChangeRequest, Prisma, PrismaClient } from '@prisma/client';
import {
  DEFAULT_SETTINGS,
  M0_FEATURE_FLAGS,
  prudentFlagDefault,
  SETTING_SCHEMAS,
} from './defaults.js';

/** Permissions requises pour proposer, puis approuver, selon la nature de la cible. */
export const CONFIG_CHANGE_PERMISSIONS: Readonly<
  Record<ConfigChangeTargetKind, { propose: string; approve: string }>
> = {
  setting: { propose: 'core.settings.propose', approve: 'core.settings.approve' },
  flag: { propose: 'core.flags.propose', approve: 'core.flags.approve' },
  role: { propose: 'core.role.assign', approve: 'core.role.approve' },
  retention_class: { propose: 'core.settings.propose', approve: 'core.settings.approve' },
  holiday: { propose: 'core.holiday.manage', approve: 'core.holiday.manage' },
  template_policy: { propose: 'core.template.manage', approve: 'core.template.manage' },
};

/** Natures appliquées par ce service. */
const APPLIED_HERE: readonly ConfigChangeTargetKind[] = ['setting', 'flag'];

/** Vue d'une demande de changement (`configChangeViewSchema`). */
export interface ConfigChangeView {
  id: UUID;
  target: { kind: ConfigChangeTargetKind; key: string };
  proposed: JsonValue;
  current?: JsonValue;
  reason: string;
  status: 'proposed' | 'approved' | 'applied' | 'rejected';
  proposedBy: UUID;
  approvedBy?: UUID;
  appliedAt?: string;
  createdAt: string;
}

/** Vue d'un flag (`featureFlagViewSchema`, plus la valeur effective). */
export interface FeatureFlagView {
  key: string;
  enabled: boolean;
  value: JsonValue;
  prudentDefault: JsonValue;
  ownerModule: ModuleCode;
  descriptionKey: string;
  version: number;
  /** Vrai si la valeur vient d'une approbation (sinon : valeur prudente). */
  approved: boolean;
  openQuestion?: string;
}

/** Dépendances du service. */
export interface PrismaSettingsServiceDeps {
  db: PrismaClient;
  /** Manifestes enregistrés (flags déclarés, INT-15). */
  manifests?: readonly BiovigilModuleManifest[];
  /** Fournis en différé (dépendances circulaires de l'assemblage). */
  authz: () => AuthzService;
  audit: () => AuditService;
  events: () => EventBus;
  now?: () => Date;
}

type Tx = Prisma.TransactionClient;

function json(v: unknown): JsonValue {
  return JSON.parse(JSON.stringify(v ?? null)) as JsonValue;
}

/** Module propriétaire d'un flag (`m4.x` → `m4` ; `sod.*`, `notifications.*`, `deadlines.*` → `m0`). */
function ownerOf(key: string, declaredBy?: ModuleCode): ModuleCode {
  if (declaredBy) return declaredBy;
  const m = /^(m[0-8])\./.exec(key);
  return (m?.[1] as ModuleCode | undefined) ?? 'm0';
}

function view(r: ConfigChangeRequest): ConfigChangeView {
  return {
    id: r.id as UUID,
    target: { kind: r.targetKind as ConfigChangeTargetKind, key: r.targetKey },
    proposed: r.proposed as JsonValue,
    ...(r.current !== null ? { current: r.current as JsonValue } : {}),
    reason: r.reason,
    status: r.status,
    proposedBy: r.proposedBy as UUID,
    ...(r.approvedBy ? { approvedBy: r.approvedBy as UUID } : {}),
    ...(r.appliedAt ? { appliedAt: r.appliedAt.toISOString() } : {}),
    createdAt: r.createdAt.toISOString(),
  };
}

/** Paramètres et flags sur PostgreSQL. */
export class PrismaSettingsService implements SettingsService {
  private readonly declared = new Map<string, { def: FeatureFlagDef; module: ModuleCode }>();
  private readonly now: () => Date;

  constructor(private readonly deps: PrismaSettingsServiceDeps) {
    this.now = deps.now ?? (() => new Date());
    for (const def of M0_FEATURE_FLAGS) this.declared.set(def.key, { def, module: 'm0' });
    for (const m of deps.manifests ?? []) {
      for (const def of m.featureFlags ?? []) {
        if (this.declared.has(def.key)) {
          throw new BiovigilError('CONFLICT', 'errors.settings.duplicate_flag', { key: def.key });
        }
        this.declared.set(def.key, { def, module: m.module });
      }
    }
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  async get<K extends keyof SettingsRegistry>(key: K): Promise<SettingsRegistry[K]> {
    const row = await this.deps.db.setting.findUnique({ where: { key } });
    if (row) return row.value as unknown as SettingsRegistry[K];
    if (key in DEFAULT_SETTINGS) {
      return structuredClone(DEFAULT_SETTINGS[key]) as SettingsRegistry[K];
    }
    throw new BiovigilError('NOT_FOUND', 'errors.settings.unknown_key', { key });
  }

  /** Paramètres en vigueur (base, sinon défaut ; clés sans valeur omises). */
  async all(): Promise<Record<string, JsonValue>> {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) out[k] = json(v);
    for (const row of await this.deps.db.setting.findMany({ orderBy: { key: 'asc' } })) {
      out[row.key] = row.value as JsonValue;
    }
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  }

  /** Valeur prudente d'un flag : manifeste, sinon M0. */
  prudentDefault(key: string): JsonValue {
    const d = this.declared.get(key);
    return d ? structuredClone(d.def.prudentDefault) : prudentFlagDefault(key);
  }

  /** Valeur d'un flag de toute nature : approuvée, sinon valeur prudente. */
  async flagValue(key: string): Promise<JsonValue> {
    const row = await this.deps.db.featureFlag.findUnique({ where: { key } });
    if (row) return (row.value as JsonValue | null) ?? row.enabled;
    return this.prudentDefault(key);
  }

  /** `SettingsService.value` : paramètre de toute nature ; valeur prudente si la clé est absente. */
  value(key: string): Promise<JsonValue> {
    return this.flagValue(key);
  }

  /** `SettingsService.flag` : flag booléen ; valeur prudente si la clé est absente. */
  async flag(key: string): Promise<boolean> {
    const value = await this.flagValue(key);
    if (typeof value !== 'boolean') {
      throw new BiovigilError('VALIDATION', 'errors.settings.flag_not_boolean', { key });
    }
    return value;
  }

  /** Flags déclarés (M0 et manifestes) et flags en base, avec leur valeur effective. */
  async listFlags(): Promise<FeatureFlagView[]> {
    const rows = new Map(
      (await this.deps.db.featureFlag.findMany()).map((r) => [r.key, r] as const),
    );
    const keys = [...new Set([...this.declared.keys(), ...rows.keys()])].sort();
    return keys.map((key) => {
      const row = rows.get(key);
      const d = this.declared.get(key);
      const prudent = row ? (row.prudentDefault as JsonValue) : this.prudentDefault(key);
      const value = row ? ((row.value as JsonValue | null) ?? row.enabled) : prudent;
      return {
        key,
        enabled: typeof value === 'boolean' ? value : true,
        value,
        prudentDefault: prudent,
        ownerModule: row?.ownerModule ?? ownerOf(key, d?.module),
        descriptionKey: row?.descriptionKey ?? d?.def.descriptionKey ?? `flags.${key}`,
        version: row?.version ?? 1,
        approved: Boolean(row),
        ...(d?.def.openQuestion ? { openQuestion: d.def.openQuestion } : {}),
      };
    });
  }

  /** Demandes de changement (les plus récentes d'abord). */
  async listChanges(
    filter: { status?: ConfigChangeView['status'][] } = {},
    page: { cursor?: string; limit?: number } = {},
  ): Promise<{ items: ConfigChangeView[]; nextCursor?: string }> {
    const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
    const rows = await this.deps.db.configChangeRequest.findMany({
      where: {
        ...(filter.status ? { status: { in: filter.status } } : {}),
        ...(page.cursor ? { id: { lt: page.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const items = rows.slice(0, limit).map(view);
    const last = items[items.length - 1];
    return { items, ...(rows.length > limit && last ? { nextCursor: last.id } : {}) };
  }

  // ───────────────────────────── Écriture ─────────────────────────────

  private async currentValue(
    db: Tx | PrismaClient,
    kind: ConfigChangeTargetKind,
    key: string,
  ): Promise<JsonValue | null> {
    if (kind === 'setting') {
      const row = await db.setting.findUnique({ where: { key } });
      if (row) return row.value as JsonValue;
      return key in DEFAULT_SETTINGS ? json(DEFAULT_SETTINGS[key as keyof SettingsRegistry]) : null;
    }
    if (kind === 'flag') {
      const row = await db.featureFlag.findUnique({ where: { key } });
      return row ? ((row.value as JsonValue | null) ?? row.enabled) : this.prudentDefault(key);
    }
    return null;
  }

  private validate(kind: ConfigChangeTargetKind, key: string, proposed: JsonValue): void {
    if (kind === 'setting') {
      const schema = SETTING_SCHEMAS[key as keyof SettingsRegistry];
      if (!schema) throw new BiovigilError('NOT_FOUND', 'errors.settings.unknown_key', { key });
      if (!schema.safeParse(proposed).success) {
        throw new BiovigilError('VALIDATION', 'errors.settings.invalid_value', { key });
      }
    }
    if (kind === 'flag') {
      // Même nature que la valeur prudente (booléen par défaut).
      if (typeof proposed !== typeof this.prudentDefault(key)) {
        throw new BiovigilError('VALIDATION', 'errors.settings.flag_boolean', { key });
      }
    }
  }

  async proposeChange(
    ctx: RequestContext,
    target: { kind: ConfigChangeTargetKind; key: string },
    proposed: JsonValue,
    reason: string,
  ): Promise<{ changeRequestId: UUID }> {
    const v = await this.propose(ctx, { target, proposed, reason });
    return { changeRequestId: v.id };
  }

  /** Propose un changement (audité) et renvoie la demande. */
  async propose(ctx: RequestContext, raw: unknown): Promise<ConfigChangeView> {
    const input = configChangeInputSchema.parse(raw);
    const { kind, key } = input.target;
    await this.deps.authz().assert(ctx, CONFIG_CHANGE_PERMISSIONS[kind].propose);
    this.validate(kind, key, input.proposed as JsonValue);
    const pending = await this.deps.db.configChangeRequest.findFirst({
      where: { targetKind: kind, targetKey: key, status: 'proposed' },
    });
    if (pending) {
      throw new BiovigilError('CONFLICT', 'errors.settings.change_pending', { id: pending.id });
    }
    return this.deps.db.$transaction(async (tx) => {
      const current = await this.currentValue(tx, kind, key);
      const row = await tx.configChangeRequest.create({
        data: {
          targetKind: kind,
          targetKey: key,
          proposed: input.proposed as Prisma.InputJsonValue,
          ...(current !== null ? { current: current as Prisma.InputJsonValue } : {}),
          reason: input.reason,
          proposedBy: ctx.actor.id,
        },
      });
      await this.deps.audit().record(
        { ...ctx, tx: tx as unknown as TxClient },
        {
          action: 'create',
          entity: { module: 'm0', type: 'config_change_request', id: row.id as UUID },
          after: { targetKind: kind, targetKey: key, proposed: input.proposed as JsonValue },
          reason: input.reason,
        },
      );
      return view(row);
    });
  }

  private async open(id: string): Promise<ConfigChangeRequest> {
    const row = await this.deps.db.configChangeRequest.findUnique({ where: { id } });
    if (!row) throw new BiovigilError('NOT_FOUND', 'errors.settings.change_not_found', { id });
    if (row.status !== 'proposed') {
      throw new BiovigilError('INVALID_STATE', 'errors.settings.change_closed', {
        status: row.status,
      });
    }
    return row;
  }

  /**
   * Approuve et applique (REQ-M0-005) : seconde personne, audit `config_change` avant/après,
   * `core.config.changed`, dans une seule transaction.
   */
  async approveChange(ctx: RequestContext, id: string, reason: string): Promise<ConfigChangeView> {
    const req = await this.open(id);
    const kind = req.targetKind as ConfigChangeTargetKind;
    await this.deps.authz().assert(ctx, CONFIG_CHANGE_PERMISSIONS[kind].approve);
    if (req.proposedBy === ctx.actor.id && (await this.flag('sod.requester_cannot_approve'))) {
      throw new BiovigilError('FORBIDDEN', 'errors.sod.requester_cannot_approve');
    }
    if (!APPLIED_HERE.includes(kind)) {
      throw new BiovigilError('INVALID_STATE', 'errors.settings.no_applier', { kind });
    }
    const appliedAt = this.now();
    return this.deps.db.$transaction(async (tx) => {
      const before = await this.currentValue(tx, kind, req.targetKey);
      const proposed = req.proposed as JsonValue;
      if (kind === 'setting') {
        await tx.setting.upsert({
          where: { key: req.targetKey },
          create: {
            key: req.targetKey,
            value: proposed as Prisma.InputJsonValue,
            updatedBy: ctx.actor.id,
          },
          update: {
            value: proposed as Prisma.InputJsonValue,
            version: { increment: 1 },
            updatedBy: ctx.actor.id,
          },
        });
      } else {
        const d = this.declared.get(req.targetKey);
        const enabled = typeof proposed === 'boolean' ? proposed : true;
        await tx.featureFlag.upsert({
          where: { key: req.targetKey },
          create: {
            key: req.targetKey,
            enabled,
            value: proposed as Prisma.InputJsonValue,
            prudentDefault: this.prudentDefault(req.targetKey) as Prisma.InputJsonValue,
            descriptionKey: d?.def.descriptionKey ?? `flags.${req.targetKey}`,
            ownerModule: ownerOf(req.targetKey, d?.module),
          },
          update: {
            enabled,
            value: proposed as Prisma.InputJsonValue,
            version: { increment: 1 },
          },
        });
      }
      const updated = await tx.configChangeRequest.update({
        where: { id: req.id, status: 'proposed' },
        data: { status: 'applied', approvedBy: ctx.actor.id, appliedAt },
      });
      const tctx = { ...ctx, tx: tx as unknown as TxClient };
      await this.deps.audit().record(tctx, {
        action: 'config_change',
        entity: { module: 'm0', type: 'config_change_request', id: req.id as UUID },
        before: { status: 'proposed', value: before },
        after: { status: 'applied', value: proposed },
        reason,
        approvedBy: ctx.actor.id,
        metadata: { targetKind: kind, targetKey: req.targetKey, requestReason: req.reason },
      });
      await this.deps.events().publish(tctx, coreConfigChanged, {
        changeRequestId: req.id as UUID,
        targetKind: kind,
        targetKey: req.targetKey,
      });
      return view(updated);
    });
  }

  /** Rejette une demande (audité). */
  async rejectChange(ctx: RequestContext, id: string, reason: string): Promise<ConfigChangeView> {
    const req = await this.open(id);
    const kind = req.targetKind as ConfigChangeTargetKind;
    await this.deps.authz().assert(ctx, CONFIG_CHANGE_PERMISSIONS[kind].approve);
    return this.deps.db.$transaction(async (tx) => {
      const updated = await tx.configChangeRequest.update({
        where: { id: req.id, status: 'proposed' },
        data: { status: 'rejected', approvedBy: ctx.actor.id },
      });
      await this.deps.audit().record(
        { ...ctx, tx: tx as unknown as TxClient },
        {
          action: 'update',
          entity: { module: 'm0', type: 'config_change_request', id: req.id as UUID },
          before: { status: 'proposed' },
          after: { status: 'rejected' },
          reason,
        },
      );
      return view(updated);
    });
  }
}
