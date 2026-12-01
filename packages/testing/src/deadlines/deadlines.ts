/**
 * Simulacre en mémoire de `DeadlineService` (M0 §3.3, §6.1, §7.1.6). Le calcul est **le même
 * code pur** que la production (`@biovigil/deadlines` : `compute`, `computeDetailed`) ; les flags
 * `deadlines.business_days.<RULE>` et `deadlines.holiday_extension.<RULE>` sont lus dans les
 * paramètres du cœur (valeur prudente : non approuvés).
 *
 * Propriété des échéances (registre 04 §2, règles 2 et 5 ; INT-03) : une règle est planifiée,
 * recommencée et marquée `met` **par son module propriétaire seulement**. Le service racine agit
 * pour M0 ; {@link InMemoryDeadlineService.forModule} rend la vue d'un module (même stockage).
 *
 * {@link InMemoryDeadlineService.tick} joue le travailleur planifié : rappels envoyés une seule fois
 * (idempotence par libellé), passage à `missed` à l'échéance, niveaux d'escalade, événements
 * `core.deadline.*`.
 *
 * @packageDocumentation
 */
import {
  coreDeadlineEscalated,
  coreDeadlineMet,
  coreDeadlineMissed,
  coreDeadlineReminderSent,
  coreDeadlineScheduled,
  coreDeadlineSuperseded,
  coreDeadlineWaived,
  deadlineMetEvidenceSchema,
  deadlineRuleDefSchema,
  isoDateSchema,
  resolveRuleVariant,
  scheduleInputSchema,
  type DeadlineComputationResult,
  type DeadlineMetEvidence,
  type DeadlineQuery,
  type DeadlineRuleDef,
  type DeadlineService,
  type DeadlineView,
  type EntityRef,
  type HolidayProvider,
  type IsoDate,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type ScheduleInput,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  compute,
  computeDetailed,
  lateMinutes,
  resolveMetAt,
  type ComputeInput,
  type ComputeOptions,
  type DeadlineComputationDetail,
} from '@biovigil/deadlines';
import { makeContext, systemActor } from '../core/context.js';
import {
  fail,
  m0Ref,
  paginate,
  parseOrFail,
  requirePermission,
  requireReason,
  resolveKit,
  sameEntity,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';
import type { InMemoryEsignService } from '../esign/esign.js';
import type { InMemoryTaskService } from '../tasks/tasks.js';

/** Type de la tâche « justification de retard » créée quand une échéance est manquée. */
export const LATE_JUSTIFICATION_TASK_TYPE = 'core.deadline.late_justification';

/** Envoi enregistré d'un rappel ou d'une escalade (forme de `DeadlineReminder`). */
export interface DeadlineDelivery {
  deadlineId: UUID;
  kind: 'reminder' | 'escalation';
  offsetLabel: string;
  level?: number;
  sentAt: string;
  to: DeadlineComputationDetail['reminders'][number]['to'];
}

/** Options du simulacre d'échéances. */
export interface InMemoryDeadlineOptions extends BusinessMockOptions {
  /** Règles enregistrées (déclarées par les modules) ; une règle inconnue est refusée. */
  rules?: readonly DeadlineRuleDef[];
  /** Fournisseur unique des jours fériés (INT-09). */
  holidays?: HolidayProvider;
  /** Simulacre de signatures : vérifie la signature `approved` d'une dérogation. */
  esign?: InMemoryEsignService;
  /** Simulacre de tâches : tâche automatique (`taskType`) et justification de retard. */
  tasks?: InMemoryTaskService;
  /** Appelé à chaque envoi (ex. brancher le simulacre de notifications). */
  onDelivery?: (delivery: DeadlineDelivery) => void | Promise<void>;
}

interface DeadlineRecord {
  view: DeadlineView;
  /** Instant du jour 0 (règles en heures) : borne inférieure de `metAt`. */
  day0At?: string;
  rule: DeadlineRuleDef;
  detail: DeadlineComputationDetail;
  owner?: { userId?: UUID; role?: string };
  delivered: string[];
}

interface SharedState {
  kit: BusinessKit;
  rules: Map<string, DeadlineRuleDef>;
  records: Map<UUID, DeadlineRecord>;
  holidays: HolidayProvider | undefined;
  log: DeadlineDelivery[];
  options: InMemoryDeadlineOptions;
}

const OPEN_STATES = ['open', 'missed'] as const;

/** Simulacre de `DeadlineService`. */
export class InMemoryDeadlineService implements DeadlineService {
  readonly kit: BusinessKit;
  private readonly s: SharedState;

  constructor(
    options: InMemoryDeadlineOptions = {},
    /** Module au nom duquel ce service agit (défaut : M0). */
    readonly module: ModuleCode = 'm0',
    shared?: SharedState,
  ) {
    this.s = shared ?? {
      kit: resolveKit(options),
      rules: new Map(),
      records: new Map(),
      holidays: options.holidays,
      log: [],
      options,
    };
    this.kit = this.s.kit;
    if (!shared) for (const r of options.rules ?? []) this.registerRule(r);
  }

  /** Vue du service pour un module propriétaire (même stockage, INT-03). */
  forModule(module: ModuleCode): InMemoryDeadlineService {
    return new InMemoryDeadlineService(this.s.options, module, this.s);
  }

  /** Branche le simulacre de tâches. */
  attachTasks(tasks: InMemoryTaskService): void {
    this.s.options = { ...this.s.options, tasks };
  }

  /** Branche le simulacre de signatures. */
  attachEsign(esign: InMemoryEsignService): void {
    this.s.options = { ...this.s.options, esign };
  }

  /** Enregistre une règle (validée par son schéma ; une version plus récente remplace). */
  registerRule(rule: DeadlineRuleDef): void {
    const parsed = deadlineRuleDefSchema.safeParse(rule);
    if (!parsed.success) {
      fail('VALIDATION', 'deadlines.errors.invalid_rule', {
        paths: parsed.error.issues.map((i) => i.path.join('.')),
      });
    }
    const existing = this.s.rules.get(rule.code);
    if (existing && existing.version > rule.version) {
      fail('CONFLICT', 'deadlines.errors.rule_version', { rule: rule.code });
    }
    this.s.rules.set(rule.code, structuredClone(rule));
  }

  /** Règles enregistrées. */
  listRules(): DeadlineRuleDef[] {
    return [...this.s.rules.values()].map((r) => structuredClone(r));
  }

  /** Règle enregistrée (`RULE_UNKNOWN` sinon). */
  requireRule(code: string): DeadlineRuleDef {
    const r = this.s.rules.get(code);
    if (!r) fail('RULE_UNKNOWN', 'deadlines.errors.rule_unknown', { rule: code });
    return r;
  }

  /** Envois enregistrés (preuve des rappels et des escalades). */
  deliveries(deadlineId?: UUID): DeadlineDelivery[] {
    return this.s.log.filter((d) => deadlineId === undefined || d.deadlineId === deadlineId);
  }

  /** Détail du calcul figé d'une échéance. */
  detailOf(id: UUID): DeadlineComputationDetail {
    return structuredClone(this.requireRecord(id).detail);
  }

  private requireRecord(id: UUID): DeadlineRecord {
    const r = this.s.records.get(id);
    if (!r) fail('NOT_FOUND', 'deadlines.errors.not_found', { deadlineId: id });
    return r;
  }

  private requireOwner(rule: DeadlineRuleDef): void {
    if (rule.module !== this.module) {
      fail('FORBIDDEN', 'deadlines.errors.not_owner_module', {
        rule: rule.code,
        owner: rule.module,
        caller: this.module,
      });
    }
  }

  private async flagsFor(rule: DeadlineRuleDef): Promise<Set<string>> {
    const keys = [
      `deadlines.business_days.${rule.code}`,
      `deadlines.holiday_extension.${rule.code}`,
    ];
    const out = new Set<string>();
    for (const k of keys) if (await this.kit.core.settings.flag(k)) out.add(k);
    return out;
  }

  private async computeOptions(rule: DeadlineRuleDef): Promise<ComputeOptions> {
    const flags = await this.flagsFor(rule);
    return {
      ...(this.s.holidays ? { holidays: this.s.holidays } : {}),
      isFlagApproved: (k) => flags.has(k),
      now: this.kit.clock.now(),
      defaultReminders: await this.kit.core.settings.get('deadlines.default_reminders'),
    };
  }

  /** Fonction pure : même calcul que `@biovigil/deadlines` (aucun flag approuvé). */
  compute(
    rule: DeadlineRuleDef,
    input: ComputeInput,
    calendar?: HolidayProvider,
  ): DeadlineComputationResult {
    const holidays = calendar ?? this.s.holidays;
    return compute(rule, input, holidays ? { holidays } : {});
  }

  /** Aperçu détaillé d'une règle enregistrée (flags du cœur compris). */
  async preview(code: string, input: ComputeInput): Promise<DeadlineComputationDetail> {
    const rule = this.requireRule(code);
    return computeDetailed(rule, input, await this.computeOptions(rule));
  }

  /** Échéance (hors contrat : endpoint `GET /deadlines/{id}`). */
  async get(ctx: RequestContext, id: UUID): Promise<DeadlineView> {
    requirePermission(ctx, 'core.deadline.read');
    return { ...this.requireRecord(id).view };
  }

  private outcome(v: DeadlineView) {
    return {
      deadlineId: v.id,
      rule: v.rule,
      entity: { ...v.entity },
      dueAt: v.dueAt,
      ...(v.metAt ? { metAt: v.metAt } : {}),
      ...(v.lateByMinutes !== undefined ? { lateByMinutes: v.lateByMinutes } : {}),
    };
  }

  private async create(
    ctx: TxRequestContext,
    input: ScheduleInput,
    rule: DeadlineRuleDef,
    parentDeadlineId?: UUID,
  ): Promise<DeadlineRecord> {
    const detail = computeDetailed(
      rule,
      {
        day0: input.day0,
        ...(input.day0At ? { day0At: input.day0At } : {}),
        ...(input.dueAt ? { dueAt: input.dueAt } : {}),
        // Plafond par l'échéance d'origine, comme `compute` et `PrismaDeadlineService`.
        ...(input.notAfter ? { notAfter: input.notAfter } : {}),
      },
      await this.computeOptions(rule),
    );
    const view: DeadlineView = {
      id: this.kit.id(),
      rule: rule.code,
      ruleVersion: rule.version,
      entity: { ...input.entity },
      day0: input.day0,
      dueAt: detail.dueAt,
      status: 'open',
      escalationLevel: 0,
      ...(parentDeadlineId ? { parentDeadlineId } : {}),
    };
    const record: DeadlineRecord = {
      view,
      rule: structuredClone(rule),
      detail,
      ...(input.day0At ? { day0At: input.day0At } : {}),
      ...(input.owner ? { owner: { ...input.owner } } : {}),
      delivered: [],
    };
    this.s.records.set(view.id, record);
    this.kit.onRollback(ctx, () => this.s.records.delete(view.id));
    await this.kit.audit(ctx, {
      action: 'create',
      entity: m0Ref('deadline', view.id),
      after: {
        rule: view.rule,
        ruleVersion: view.ruleVersion,
        entity: { ...view.entity },
        day0: view.day0,
        dueAt: view.dueAt,
        countedAs: detail.countedAs,
        ...(parentDeadlineId ? { parentDeadlineId } : {}),
        ...(input.day0Evidence?.documentId
          ? { day0EvidenceDocumentId: input.day0Evidence.documentId }
          : {}),
      },
    });
    await this.kit.publish(ctx, coreDeadlineScheduled, {
      deadlineId: view.id,
      rule: view.rule,
      entity: { ...view.entity },
      dueAt: view.dueAt,
    });
    const tasks = this.s.options.tasks;
    if (rule.taskType && tasks) {
      await tasks.create(ctx, {
        type: rule.taskType,
        entity: { ...view.entity },
        titleParams: { rule: rule.code },
        ...(input.owner?.userId ? { assigneeUserId: input.owner.userId } : {}),
        ...(input.owner?.role ? { assigneeRole: input.owner.role } : {}),
        dueAt: view.dueAt,
        deadlineId: view.id,
      });
    }
    return record;
  }

  async schedule(
    ctx: RequestContext & { tx: TxClient },
    input: ScheduleInput,
  ): Promise<DeadlineView> {
    const parsed = parseOrFail(scheduleInputSchema, input);
    const rule = resolveRuleVariant(this.requireRule(parsed.rule), parsed.variant);
    this.requireOwner(rule);
    // Idempotent sur (rule, entity, day0).
    const existing = [...this.s.records.values()].find(
      (r) =>
        r.view.rule === parsed.rule &&
        r.view.day0 === parsed.day0 &&
        sameEntity(r.view.entity, parsed.entity) &&
        r.view.status !== 'superseded',
    );
    if (existing) return { ...existing.view };
    const rec = await this.kit.run(ctx, (tctx) => this.create(tctx, parsed, rule));
    // `offset_before` déjà passée : escalade immédiate (M0 §6.1).
    // Dans la transaction de l'appelant (sinon l'escalade attend le verrou qu'elle détient).
    if (rec.detail.overdueAtPlanning) await this.tick(ctx.tx);
    return { ...rec.view };
  }

  async markMet(
    ctx: RequestContext & { tx: TxClient },
    id: UUID,
    evidence: DeadlineMetEvidence,
  ): Promise<DeadlineView> {
    const rec = this.requireRecord(id);
    this.requireOwner(rec.rule);
    if (typeof evidence?.ref !== 'string' || evidence.ref.trim().length === 0) {
      fail('VALIDATION', 'deadlines.errors.evidence_ref');
    }
    evidence = parseOrFail(deadlineMetEvidenceSchema, evidence);
    if (!rec.rule.evidenceKinds.includes(evidence.kind)) {
      fail('VALIDATION', 'deadlines.errors.evidence_kind', { kind: evidence.kind });
    }
    if (evidence.kind === 'manual_with_document' && !evidence.documentId) {
      fail('VALIDATION', 'deadlines.errors.evidence_document');
    }
    const v = rec.view;
    if (!(OPEN_STATES as readonly string[]).includes(v.status) || v.metAt) {
      fail('INVALID_STATE', 'deadlines.errors.invalid_state', { status: v.status });
    }
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, v);
      const before = v.status;
      // INT-03 : instant de la preuve (défaut : maintenant), ni futur ni antérieur au jour 0.
      const metAt = resolveMetAt(
        {
          id,
          day0: v.day0,
          ...(rec.day0At ? { day0At: rec.day0At } : {}),
          dueAt: v.dueAt,
          computationKind: rec.rule.computation.kind,
        },
        evidence.metAt,
        this.kit.clock.now(),
      );
      v.metAt = metAt.toISOString();
      const late = lateMinutes(new Date(v.dueAt), metAt);
      if (late !== null) v.lateByMinutes = late;
      if (v.status === 'open') v.status = late !== null ? 'missed' : 'met';
      await this.kit.audit(tctx, {
        action: 'status_change',
        entity: m0Ref('deadline', id),
        before: { status: before },
        after: {
          status: v.status,
          metAt: v.metAt,
          evidenceKind: evidence.kind,
          evidenceRef: evidence.ref.trim(),
          ...(evidence.documentId ? { evidenceDocumentId: evidence.documentId } : {}),
          ...(v.lateByMinutes !== undefined ? { lateByMinutes: v.lateByMinutes } : {}),
        },
      });
      if (v.status === 'met') await this.kit.publish(tctx, coreDeadlineMet, this.outcome(v));
      return { ...v };
    });
  }

  async waive(
    ctx: RequestContext & { tx: TxClient },
    id: UUID,
    justification: string,
    signatureId: UUID,
  ): Promise<DeadlineView> {
    requirePermission(ctx, 'core.deadline.waive');
    const why = requireReason(justification, 'justification');
    const v = this.requireRecord(id).view;
    if (v.status !== 'open') {
      fail('INVALID_STATE', 'deadlines.errors.invalid_state', { status: v.status });
    }
    const esign = this.s.options.esign;
    if (esign) {
      // Motif + signature `approved` du dérogataire sur un instantané de l'échéance.
      const sig = esign.getSignature(signatureId);
      const target = esign.targetOf(signatureId);
      if (
        !sig ||
        sig.meaning !== 'approved' ||
        sig.invalidatedAt ||
        sig.signerUserId !== ctx.actor.id ||
        target?.kind !== 'entity_snapshot' ||
        !sameEntity(target.entity, m0Ref('deadline', id))
      ) {
        fail('VALIDATION', 'deadlines.errors.signature_required');
      }
    }
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, v);
      v.status = 'waived';
      await this.kit.audit(tctx, {
        action: 'status_change',
        entity: m0Ref('deadline', id),
        before: { status: 'open' },
        after: { status: 'waived', signatureId },
        reason: why,
      });
      await this.kit.publish(tctx, coreDeadlineWaived, this.outcome(v));
      return { ...v };
    });
  }

  async restart(
    ctx: RequestContext & { tx: TxClient },
    id: UUID,
    newDay0: IsoDate,
    reason: string,
  ): Promise<DeadlineView> {
    const why = requireReason(reason);
    parseOrFail(isoDateSchema, newDay0);
    const rec = this.requireRecord(id);
    this.requireOwner(rec.rule);
    if (!(OPEN_STATES as readonly string[]).includes(rec.view.status)) {
      fail('INVALID_STATE', 'deadlines.errors.invalid_state', { status: rec.view.status });
    }
    // La version en vigueur de la règle s'applique à l'enfant.
    const rule = this.requireRule(rec.rule.code);
    return this.kit.run(ctx, async (tctx) => {
      this.kit.stage(tctx, rec.view);
      const before = rec.view.status;
      rec.view.status = 'superseded';
      await this.kit.audit(tctx, {
        action: 'status_change',
        entity: m0Ref('deadline', id),
        before: { status: before },
        after: { status: 'superseded', newDay0 },
        reason: why,
      });
      await this.kit.publish(tctx, coreDeadlineSuperseded, this.outcome(rec.view));
      const child = await this.create(
        tctx,
        {
          rule: rule.code,
          entity: rec.view.entity,
          day0: newDay0,
          ...(rec.owner ? { owner: rec.owner } : {}),
        },
        rule,
        id,
      );
      return { ...child.view };
    });
  }

  async listForEntity(entity: EntityRef): Promise<DeadlineView[]> {
    return [...this.s.records.values()]
      .filter((r) => sameEntity(r.view.entity, entity))
      .map((r) => ({ ...r.view }));
  }

  async query(
    ctx: RequestContext,
    filter: DeadlineQuery,
    page: PageRequest = {},
  ): Promise<Page<DeadlineView>> {
    requirePermission(ctx, 'core.deadline.read');
    const items = [...this.s.records.values()]
      .filter((r) => !filter.status || filter.status.includes(r.view.status))
      .filter((r) => !filter.dueBefore || Date.parse(r.view.dueAt) < Date.parse(filter.dueBefore))
      .filter((r) => !filter.module || r.rule.module === filter.module)
      .filter((r) => !filter.ownerUserId || r.owner?.userId === filter.ownerUserId)
      .map((r) => ({ ...r.view }))
      .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
    return paginate(items, page);
  }

  /**
   * Travailleur planifié (une passe, acteur système) : envoie les rappels et escalades échus non
   * encore envoyés, passe à `missed` les échéances ouvertes dépassées (tâche de justification de
   * retard si le simulacre de tâches est branché). Idempotent.
   */
  async tick(tx?: TxClient): Promise<DeadlineDelivery[]> {
    const base = makeContext({ actor: systemActor() }, this.kit.core.permissions);
    // `tx` : se joint à la transaction ouverte de l'appelant (aucune transaction imbriquée).
    const ctx = tx ? { ...base, tx } : base;
    const sent: DeadlineDelivery[] = [];
    await this.kit.run(ctx, async (tctx) => {
      const nowMs = this.kit.clock.now().getTime();
      const sentAt = new Date(nowMs).toISOString();
      for (const rec of this.s.records.values()) {
        const v = rec.view;
        if (!(OPEN_STATES as readonly string[]).includes(v.status) || v.metAt) continue;
        this.kit.stage(tctx, rec);
        if (v.status === 'open') {
          for (const r of rec.detail.reminders) {
            const key = `reminder:${r.label}`;
            if (Date.parse(r.at) <= nowMs && !rec.delivered.includes(key)) {
              rec.delivered.push(key);
              sent.push({
                deadlineId: v.id,
                kind: 'reminder',
                offsetLabel: r.label,
                sentAt,
                to: r.to,
              });
              await this.kit.publish(tctx, coreDeadlineReminderSent, {
                deadlineId: v.id,
                offsetLabel: r.label,
              });
            }
          }
          if (Date.parse(v.dueAt) <= nowMs) {
            v.status = 'missed';
            await this.kit.audit(tctx, {
              action: 'status_change',
              entity: m0Ref('deadline', v.id),
              before: { status: 'open' },
              after: { status: 'missed' },
            });
            await this.kit.publish(tctx, coreDeadlineMissed, this.outcome(v));
            await this.s.options.tasks?.create(tctx, {
              type: LATE_JUSTIFICATION_TASK_TYPE,
              entity: { ...v.entity },
              titleParams: { rule: v.rule },
              ...(rec.owner?.userId ? { assigneeUserId: rec.owner.userId } : {}),
              ...(rec.owner?.role ? { assigneeRole: rec.owner.role } : {}),
              deadlineId: v.id,
              dueAt: v.dueAt,
              priority: 'critical',
            });
          }
        }
        for (const e of rec.detail.escalations) {
          const key = `escalation:${e.level}`;
          if (Date.parse(e.at) <= nowMs && !rec.delivered.includes(key)) {
            rec.delivered.push(key);
            v.escalationLevel = Math.max(v.escalationLevel, e.level);
            sent.push({
              deadlineId: v.id,
              kind: 'escalation',
              offsetLabel: e.label,
              level: e.level,
              sentAt,
              to: e.to,
            });
            await this.kit.publish(tctx, coreDeadlineEscalated, {
              deadlineId: v.id,
              level: e.level,
            });
          }
        }
      }
    });
    for (const d of sent) {
      this.s.log.push(d);
      await this.s.options.onDelivery?.(d);
    }
    return sent;
  }
}
