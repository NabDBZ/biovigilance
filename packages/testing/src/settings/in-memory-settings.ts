/**
 * Simulacre de `SettingsService` (M0 §7.1.12 ; REQ-M0-005) : paramètres typés, flags à valeur
 * prudente par défaut et demandes de changement **à deux personnes** (le demandeur ne peut pas
 * approuver), auditées (`config_change`) et publiées (`core.config.changed`).
 *
 * Flags des modules (INT-15, contrats 0.3.0) : tant qu'aucune valeur n'est approuvée, `flag()`
 * renvoie la valeur prudente **déclarée au manifeste** (`featureFlags[].prudentDefault`), puis
 * les valeurs prudentes connues de M0 ({@link prudentFlagDefault}).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  configChangeInputSchema,
  coreConfigChanged,
  type AuditService,
  type AuthzService,
  type ConfigChangeTargetKind,
  type EventBus,
  type FeatureFlagDef,
  type IsoInstant,
  type JsonValue,
  type RequestContext,
  type SettingsRegistry,
  type SettingsService,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from '../core/clock.js';
import { uuidv7 } from '../core/ids.js';
import type { InMemoryTransactions } from '../core/transactions.js';
import { DEFAULT_SETTINGS, prudentFlagDefault } from './defaults.js';

/** Permission requise pour proposer, puis pour approuver, selon la cible. */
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

/** Demande de changement de configuration. */
export interface ConfigChangeRequestRecord {
  id: UUID;
  targetKind: ConfigChangeTargetKind;
  targetKey: string;
  proposed: JsonValue;
  current: JsonValue | null;
  reason: string;
  status: 'proposed' | 'applied' | 'rejected';
  proposedBy: UUID;
  approvedBy?: UUID;
  appliedAt?: IsoInstant;
  createdAt: IsoInstant;
}

/** Dépendances du simulacre des paramètres. */
export interface InMemorySettingsDeps {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  audit: () => AuditService;
  authz: () => AuthzService;
  events: () => EventBus;
}

/** Simulacre des paramètres et des flags. */
export class InMemorySettingsService implements SettingsService {
  private readonly settings = new Map<string, JsonValue>();
  private readonly flags = new Map<string, JsonValue>();
  private readonly declared = new Map<string, FeatureFlagDef>();
  private readonly requests = new Map<UUID, ConfigChangeRequestRecord>();

  constructor(private readonly deps: InMemorySettingsDeps) {
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS))
      this.settings.set(k, structuredClone(v) as JsonValue);
  }

  async get<K extends keyof SettingsRegistry>(key: K): Promise<SettingsRegistry[K]> {
    if (!this.settings.has(key))
      throw new BiovigilError('NOT_FOUND', 'errors.settings.unknown_key', { key });
    return structuredClone(this.settings.get(key)) as SettingsRegistry[K];
  }

  /**
   * Valeur d'un flag booléen : valeur approuvée, sinon valeur prudente du manifeste, sinon
   * valeur prudente de M0. Un flag déclaré non booléen (ex. `m1.hc_cv_format`) se lit par
   * {@link flagValue}.
   */
  async flag(key: string): Promise<boolean> {
    const value = await this.flagValue(key);
    if (typeof value !== 'boolean') {
      throw new BiovigilError('VALIDATION', 'errors.settings.flag_not_boolean', { key });
    }
    return value;
  }

  /** `SettingsService.value` : paramètre de toute nature (valeur approuvée, sinon prudente). */
  value(key: string): Promise<JsonValue> {
    return this.flagValue(key);
  }

  /** Valeur d'un flag de toute nature : approuvée, sinon valeur prudente. */
  async flagValue(key: string): Promise<JsonValue> {
    const approved = this.flags.get(key);
    if (approved !== undefined) return structuredClone(approved);
    const def = this.declared.get(key);
    if (def) return structuredClone(def.prudentDefault);
    return prudentFlagDefault(key);
  }

  /** Enregistre les flags déclarés par un manifeste (`featureFlags`, INT-15). */
  registerFeatureFlags(flags: readonly FeatureFlagDef[] = []): void {
    for (const f of flags) {
      if (this.declared.has(f.key)) {
        throw new BiovigilError('CONFLICT', 'errors.settings.duplicate_flag', { key: f.key });
      }
      this.declared.set(f.key, structuredClone(f));
    }
  }

  /** Flags déclarés par les manifestes enregistrés. */
  declaredFlags(): FeatureFlagDef[] {
    return [...this.declared.values()].map((f) => structuredClone(f));
  }

  private currentValue(kind: ConfigChangeTargetKind, key: string): JsonValue | null {
    if (kind === 'setting') return this.settings.get(key) ?? null;
    if (kind === 'flag') return this.flags.get(key) ?? null;
    return null;
  }

  async proposeChange(
    ctx: RequestContext,
    target: { kind: ConfigChangeTargetKind; key: string },
    proposed: JsonValue,
    reason: string,
  ): Promise<{ changeRequestId: UUID }> {
    const input = configChangeInputSchema.parse({ target, proposed, reason });
    await this.deps.authz().assert(ctx, CONFIG_CHANGE_PERMISSIONS[input.target.kind].propose);
    if (input.target.kind === 'flag') {
      // Même nature que la valeur prudente déclarée (booléen par défaut).
      const def = this.declared.get(input.target.key);
      const expected = def ? typeof def.prudentDefault : 'boolean';
      if (typeof input.proposed !== expected) {
        throw new BiovigilError('VALIDATION', 'errors.settings.flag_boolean', {
          key: input.target.key,
        });
      }
    }
    if (input.target.kind === 'setting' && !this.settings.has(input.target.key)) {
      throw new BiovigilError('NOT_FOUND', 'errors.settings.unknown_key', {
        key: input.target.key,
      });
    }
    const id = uuidv7(this.deps.clock.now());
    const record: ConfigChangeRequestRecord = {
      id,
      targetKind: input.target.kind,
      targetKey: input.target.key,
      proposed: input.proposed,
      current: this.currentValue(input.target.kind, input.target.key),
      reason: input.reason,
      status: 'proposed',
      proposedBy: ctx.actor.id,
      createdAt: this.deps.clock.nowIso(),
    };
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: 'config_change_request', id },
        after: {
          targetKind: record.targetKind,
          targetKey: record.targetKey,
          proposed: record.proposed,
        },
        reason: record.reason,
      });
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        this.requests.set(id, record);
      });
    });
    return { changeRequestId: id };
  }

  // ───────── Outils hors contrat (implémentés par M0-50 dans l'API) ─────────

  /**
   * Approuve et applique une demande : seconde personne obligatoire (REQ-M0-005, flag
   * `sod.requester_cannot_approve`), audit `config_change` avant/après, `core.config.changed`.
   */
  async approveChange(
    ctx: RequestContext,
    changeRequestId: UUID,
  ): Promise<ConfigChangeRequestRecord> {
    const req = this.requests.get(changeRequestId);
    if (!req)
      throw new BiovigilError('NOT_FOUND', 'errors.settings.change_not_found', { changeRequestId });
    if (req.status !== 'proposed')
      throw new BiovigilError('INVALID_STATE', 'errors.settings.change_closed');
    await this.deps.authz().assert(ctx, CONFIG_CHANGE_PERMISSIONS[req.targetKind].approve);
    if (req.proposedBy === ctx.actor.id && (await this.flag('sod.requester_cannot_approve'))) {
      throw new BiovigilError('FORBIDDEN', 'errors.sod.requester_cannot_approve');
    }
    const before = this.currentValue(req.targetKind, req.targetKey);
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'config_change',
        entity: { module: 'm0', type: 'config_change_request', id: req.id },
        before: { value: before },
        after: { value: req.proposed },
        reason: req.reason,
        approvedBy: ctx.actor.id,
        metadata: { targetKind: req.targetKind, targetKey: req.targetKey },
      });
      await this.deps.events().publish(tctx, coreConfigChanged, {
        changeRequestId: req.id,
        targetKind: req.targetKind,
        targetKey: req.targetKey,
      });
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        if (req.targetKind === 'setting') this.settings.set(req.targetKey, req.proposed);
        if (req.targetKind === 'flag') this.flags.set(req.targetKey, req.proposed);
        req.status = 'applied';
        req.approvedBy = ctx.actor.id;
        req.appliedAt = this.deps.clock.nowIso();
      });
    });
    return { ...req };
  }

  /** Rejette une demande (audité) ; mêmes permissions que l'approbation. */
  async rejectChange(
    ctx: RequestContext,
    changeRequestId: UUID,
    reason: string,
  ): Promise<ConfigChangeRequestRecord> {
    const req = this.requests.get(changeRequestId);
    if (!req)
      throw new BiovigilError('NOT_FOUND', 'errors.settings.change_not_found', { changeRequestId });
    if (req.status !== 'proposed')
      throw new BiovigilError('INVALID_STATE', 'errors.settings.change_closed');
    await this.deps.authz().assert(ctx, CONFIG_CHANGE_PERMISSIONS[req.targetKind].approve);
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'update',
        entity: { module: 'm0', type: 'config_change_request', id: req.id },
        before: { status: 'proposed' },
        after: { status: 'rejected' },
        reason,
      });
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        req.status = 'rejected';
        req.approvedBy = ctx.actor.id;
      });
    });
    return { ...req };
  }

  /** Demandes de changement, les plus récentes d'abord (hors contrat). */
  listChanges(): ConfigChangeRequestRecord[] {
    return [...this.requests.values()].reverse().map((r) => ({ ...r }));
  }

  /** Paramètres en vigueur (hors contrat). */
  allSettings(): Record<string, JsonValue> {
    return Object.fromEntries(
      [...this.settings.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, structuredClone(v)]),
    );
  }

  /** Flags approuvés (hors contrat). */
  approvedFlags(): Record<string, JsonValue> {
    return Object.fromEntries([...this.flags.entries()].map(([k, v]) => [k, structuredClone(v)]));
  }

  /** Demande de changement. */
  changeRequest(id: UUID): ConfigChangeRequestRecord | undefined {
    const r = this.requests.get(id);
    return r ? { ...r } : undefined;
  }

  /** Fixe directement un flag (mise en place d'un test, sans audit). */
  setFlagForTest(key: string, value: JsonValue): void {
    this.flags.set(key, structuredClone(value));
  }

  /** Fixe directement un paramètre (mise en place d'un test, sans audit). */
  setSettingForTest<K extends keyof SettingsRegistry>(key: K, value: SettingsRegistry[K]): void {
    this.settings.set(key, structuredClone(value) as JsonValue);
  }
}
