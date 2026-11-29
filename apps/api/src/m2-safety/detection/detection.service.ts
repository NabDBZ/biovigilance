/**
 * Moteur de détection des signaux (lot M2-12 ; M2 §3.3 étapes 1 et 2, §6 ; REQ-M2-014, 017, 018) :
 *
 * - **règles** : méthode, paramètres, cadence **justifiée** (REQ-M2-014) ; PRR et ROR refusés tant
 *   que l'indicateur `m2.detection.disproportionality_enabled` est faux (valeur prudente) ;
 *   échéance `M2_SIGNAL_DETECTION_CYCLE` (30 j ; une cadence plus courte plafonne l'échéance) ;
 * - **exécutions** : lecture des cas par l'API agrégée de M1 (sans PII), calcul pur
 *   ({@link computeDetection}), hachage de l'entrée (reproductibilité), journal d'exécution
 *   (`M2DetectionRun`), `safety.detection.completed` ; un dépassement n'est **pas** un signal
 *   (REQ-M2-017 : validation requise) ;
 * - **revue PSQ** : conclusion obligatoire, création des signaux retenus (`aggregate_detection`,
 *   référence à l'exécution), échéance du cycle satisfaite puis replanifiée ;
 * - **tâche de fond** `detection_due` : exécute les règles dont la cadence est échue.
 *
 * Cadence au-delà de 30 j : l'échéance reste à 30 j (valeur prudente) tant que la règle n'accepte
 * pas de variante (demande `2026-11-28-m2-variantes-echeance`).
 *
 * @packageDocumentation
 */
import {
  pageRequestQuerySchema,
  type JsonValue,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  M2_SIGNAL_DETECTION_CADENCE_DAYS,
  m2DetectionRuleBodySchema,
  m2DetectionRunBodySchema,
  m2DetectionRunListQuerySchema,
  m2DetectionRunReviewBodySchema,
  safetyDetectionCompleted,
} from '@biovigil/contracts/m2';
import type { M1CasePort, M2AggregateCase } from '../adapters/m1/m1-client.js';
import {
  audit,
  canonicalJson,
  easternDate,
  endOfEasternDay,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  publish,
  sha256Hex,
  write,
  type M2Platform,
} from '../common/platform.js';
import type { SignalService } from '../signals/signal.service.js';
import type { M2Rec } from '../store/model.js';
import type { M2Store } from '../store/store.js';
import {
  DISPROPORTIONALITY_METHODS,
  computeDetection,
  type DetectionParams,
  type DetectionResult,
} from './methods.js';

type RuleRecord = M2Rec<'detectionRule'>;
type RunRecord = M2Rec<'detectionRun'>;

const ruleRef = (id: string) => m2Ref('m2_detection_rule', id);
const runRef = (id: string) => m2Ref('m2_detection_run', id);
const DAY_MS = 86_400_000;
const addDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Vue d'une règle (contrat `m2DetectionRuleSchema`). */
export function ruleView(r: RuleRecord) {
  return {
    id: r.id,
    substanceId: r.substanceId,
    method: r.method,
    params: r.params as Record<string, number | boolean | string>,
    cadenceDays: r.cadenceDays,
    justification: r.justification,
    active: r.active,
    approvedVersionId: r.approvedVersionId,
  };
}

/** Vue d'une exécution (contrat `m2DetectionRunSchema`). */
export function runView(r: RunRecord) {
  return {
    id: r.id,
    ruleId: r.ruleId,
    substanceId: r.substanceId,
    periodStart: r.periodStart,
    periodEnd: r.periodEnd,
    runAt: r.runAt,
    inputHash: r.inputHash,
    results: r.results as unknown as DetectionResult[],
    candidatesCreated: r.candidatesCreated,
    reviewerId: r.reviewerId,
    reviewedAt: r.reviewedAt,
    reviewConclusion: r.reviewConclusion,
  };
}

/** Moteur de détection. */
export class DetectionService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly signals: SignalService,
    private readonly m1: M1CasePort,
  ) {}

  private async disproportionalityEnabled(): Promise<boolean> {
    try {
      return await this.p.settings.flag('m2.detection.disproportionality_enabled');
    } catch {
      return false;
    }
  }

  /** Échéance du prochain cycle d'une règle (plafonnée par une cadence plus courte). */
  private async scheduleCycle(tctx: TxRequestContext, rule: RuleRecord, from: string) {
    const day0 = easternDate(from);
    await this.p.deadlines.schedule(tctx, {
      rule: 'M2_SIGNAL_DETECTION_CYCLE',
      entity: ruleRef(rule.id),
      day0,
      day0At: from,
      owner: { role: 'pv_specialist' },
      ...(rule.cadenceDays < M2_SIGNAL_DETECTION_CADENCE_DAYS
        ? { notAfter: endOfEasternDay(addDays(day0, rule.cadenceDays)) }
        : {}),
    });
  }

  async listRules(ctx: RequestContext, query: unknown = {}) {
    await this.p.authz.assert(ctx, 'm2.detection_rule.manage');
    const q = parseInput(pageRequestQuerySchema, query);
    return paginate((await this.store.find('detectionRule')).map(ruleView), q);
  }

  /** `POST /detection-rules` (pv_head) : cadence justifiée ; PRR et ROR soumis à l'indicateur. */
  async createRule(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2DetectionRuleBodySchema, body);
    if (
      DISPROPORTIONALITY_METHODS.includes(input.method) &&
      !(await this.disproportionalityEnabled())
    ) {
      fail('INVALID_STATE', 'disproportionality_disabled', { method: input.method });
    }
    return write(this.p, ctx, 'm2.detection_rule.manage', undefined, async (tctx) => {
      const now = nowIso(this.p.clock);
      const rec: RuleRecord = {
        id: newId(this.p.clock),
        substanceId: input.substanceId ?? null,
        method: input.method,
        params: input.params as JsonValue,
        cadenceDays: input.cadenceDays,
        justification: input.justification,
        active: true,
        approvedVersionId: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedReason: null,
      };
      await this.store.insert(tctx, 'detectionRule', rec);
      await audit(this.p, tctx, {
        action: 'create',
        entity: ruleRef(rec.id),
        after: ruleView(rec) as unknown as JsonValue,
        reason: input.justification,
      });
      await this.scheduleCycle(tctx, rec, now);
      return ruleView(rec);
    });
  }

  async listRuns(ctx: RequestContext, query: unknown) {
    const q = parseInput(m2DetectionRunListQuerySchema, query);
    await this.p.authz.assert(ctx, 'm2.signal.read');
    const runs = await this.store.find('detectionRun', {
      ...(q.ruleId ? { ruleId: q.ruleId } : {}),
      ...(q.substanceId ? { substanceId: q.substanceId } : {}),
    });
    return paginate(runs.sort((a, b) => (a.runAt < b.runAt ? 1 : -1)).map(runView), q);
  }

  private async fetch(substanceId: string | undefined, from: string, to: string, asOf: string) {
    const cases = await this.m1.fetchCases({
      ...(substanceId ? { substanceId } : {}),
      receivedFrom: from,
      receivedTo: to,
      asOf,
    } as never);
    return cases;
  }

  /** Exposition validée (patients-années) couvrant exactement une période, si connue. */
  private async exposure(
    substanceId: string,
    from: string,
    to: string,
  ): Promise<number | undefined> {
    const rows = (await this.store.find('exposure', { substanceId })).filter(
      (e) => e.validatedAt && e.periodStart <= from && e.periodEnd >= to && e.patientYears,
    );
    const total = rows.reduce((s, e) => s + Number(e.patientYears), 0);
    return total > 0 ? total : undefined;
  }

  /** Exécute une règle sur une substance et une période (transaction existante). */
  async runInTx(
    tctx: TxRequestContext,
    rule: RuleRecord,
    substanceId: string,
    periodStart: string,
    periodEnd: string,
  ): Promise<RunRecord> {
    if (periodEnd < periodStart) fail('VALIDATION', 'period_invalid', { periodStart, periodEnd });
    if (
      DISPROPORTIONALITY_METHODS.includes(rule.method) &&
      !(await this.disproportionalityEnabled())
    ) {
      fail('INVALID_STATE', 'disproportionality_disabled', { method: rule.method });
    }
    const asOf = nowIso(this.p.clock);
    const cases = await this.fetch(substanceId, periodStart, periodEnd, asOf);
    let baseline: M2AggregateCase[] | undefined;
    let background: M2AggregateCase[] | undefined;
    let exposure: { current?: number; baseline?: number } | undefined;
    const days = Math.round((Date.parse(periodEnd) - Date.parse(periodStart)) / DAY_MS) + 1;
    if (rule.method === 'interval_rate_change') {
      const bEnd = addDays(periodStart, -1);
      const bStart = addDays(bEnd, -(days - 1));
      baseline = await this.fetch(substanceId, bStart, bEnd, asOf);
      const current = await this.exposure(substanceId, periodStart, periodEnd);
      const base = await this.exposure(substanceId, bStart, bEnd);
      exposure = {
        ...(current !== undefined ? { current } : {}),
        ...(base !== undefined ? { baseline: base } : {}),
      };
    }
    if (DISPROPORTIONALITY_METHODS.includes(rule.method)) {
      background = await this.fetch(undefined, periodStart, periodEnd, asOf);
    }
    const params = rule.params as DetectionParams;
    const results = computeDetection({
      method: rule.method,
      params,
      cases,
      ...(baseline ? { baseline } : {}),
      ...(exposure ? { exposure } : {}),
      ...(background ? { background } : {}),
    });
    const digest = (list: readonly M2AggregateCase[] | undefined) =>
      (list ?? []).map((c) => ({
        id: c.caseId,
        v: c.versionNo,
        n: c.nullified,
        pts: c.pts.map((p) => p.ptCode),
        ss: c.specialSituations,
      }));
    const inputHash = sha256Hex(
      canonicalJson({
        rule: { id: rule.id, method: rule.method, params },
        substanceId,
        periodStart,
        periodEnd,
        cases: digest(cases),
        baseline: digest(baseline),
        background: digest(background),
        exposure: exposure ?? null,
      }),
    );
    const run: RunRecord = {
      id: newId(this.p.clock),
      ruleId: rule.id,
      substanceId,
      periodStart,
      periodEnd,
      runAt: asOf,
      inputHash,
      results: results as unknown as JsonValue,
      candidatesCreated: 0,
      reviewerId: null,
      reviewedAt: null,
      reviewConclusion: null,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'detectionRun', run);
    const exceeded = results.filter((r) => r.exceeded).length;
    await audit(this.p, tctx, {
      action: 'create',
      entity: runRef(run.id),
      after: { ruleId: rule.id, substanceId, periodStart, periodEnd, inputHash, exceeded },
    });
    await publish(this.p, tctx, safetyDetectionCompleted, {
      runId: run.id as UUID,
      ruleId: rule.id as UUID,
      substanceId: substanceId as UUID,
      candidates: exceeded,
    });
    return run;
  }

  /** `POST /detection-runs` (pv_specialist ; système par la tâche de fond). */
  async run(ctx: RequestContext, body: unknown) {
    const input = parseInput(m2DetectionRunBodySchema, body);
    const rule = await this.store.get('detectionRule', input.ruleId);
    if (!rule || rule.deletedAt)
      fail('NOT_FOUND', 'detection_rule_not_found', { id: input.ruleId });
    const substanceId = rule.substanceId;
    if (!substanceId) fail('VALIDATION', 'detection_rule_substance_required', { id: rule.id });
    return write(
      this.p,
      ctx,
      'm2.detection_run.execute',
      { entity: ruleRef(rule.id) },
      async (tctx) =>
        runView(await this.runInTx(tctx, rule, substanceId, input.periodStart, input.periodEnd)),
    );
  }

  /** `POST /detection-runs/:id/review` (PSQ) : conclusion, signaux créés, cycle satisfait. */
  async review(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2DetectionRunReviewBodySchema, body);
    return write(this.p, ctx, 'm2.detection_run.review', { entity: runRef(id) }, async (tctx) => {
      const run = await this.store.get('detectionRun', id);
      if (!run || run.deletedAt) fail('NOT_FOUND', 'detection_run_not_found', { id });
      if (run.reviewedAt) fail('INVALID_STATE', 'detection_run_reviewed', { id });
      const results = run.results as unknown as DetectionResult[];
      for (const s of input.createSignals) {
        if (!results.some((r) => r.ptCode === s.ptCode)) {
          fail('VALIDATION', 'detection_pt_not_in_run', { id, ptCode: s.ptCode });
        }
      }
      const rule = await this.store.get('detectionRule', run.ruleId);
      for (const s of input.createSignals) {
        await this.signals.createInTx(tctx, {
          substanceId: run.substanceId,
          presentationIds: [],
          title: s.title,
          meddraPtCode: s.ptCode,
          sourceType: 'aggregate_detection',
          sourceRefs: [{ module: 'm2', entityType: 'm2_detection_run', entityId: run.id as UUID }],
          emergingIssue: s.emergingIssue,
        } as never);
      }
      const now = nowIso(this.p.clock);
      const next: RunRecord = {
        ...run,
        reviewerId: ctx.actor.id,
        reviewedAt: now,
        reviewConclusion: input.conclusion,
        candidatesCreated: input.createSignals.length,
      };
      // Journal d'exécution : la revue complète l'enregistrement (ajout seulement des champs de revue).
      await this.store.update(tctx, 'detectionRun', next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: runRef(id),
        before: { reviewedAt: null },
        after: { reviewedAt: now, signalsCreated: input.createSignals.length },
        reason: input.conclusion,
      });
      if (rule) {
        for (const d of await this.p.deadlines.listForEntity(ruleRef(rule.id))) {
          if (
            d.rule === 'M2_SIGNAL_DETECTION_CYCLE' &&
            (d.status === 'open' || d.status === 'missed')
          ) {
            await this.p.deadlines.markMet(tctx, d.id, {
              kind: 'entity_state',
              ref: `m2_detection_run:${id}:reviewed`,
            });
          }
        }
        await this.scheduleCycle(tctx, rule, now);
      }
      return runView(next);
    });
  }

  /** Substances couvertes par M2 (calendriers actifs) pour une règle « toutes substances ». */
  private async substances(rule: RuleRecord): Promise<string[]> {
    if (rule.substanceId) return [rule.substanceId];
    return [
      ...new Set((await this.store.find('schedule', { active: true })).map((s) => s.substanceId)),
    ];
  }

  /** Tâche de fond `detection_due` : exécute les règles actives dont la cadence est échue. */
  async runDue(ctx: RequestContext): Promise<{ runs: number; exceeded: number }> {
    return this.p.transactions.run(ctx, async (tctx) => {
      const today = easternDate(this.p.clock.now());
      const yesterday = addDays(today, -1);
      let runs = 0;
      let exceeded = 0;
      for (const rule of await this.store.find('detectionRule', { active: true })) {
        if (rule.method === 'manual_case_review') continue;
        if (
          DISPROPORTIONALITY_METHODS.includes(rule.method) &&
          !(await this.disproportionalityEnabled())
        ) {
          continue;
        }
        for (const substanceId of await this.substances(rule)) {
          const last = (
            await this.store.find('detectionRun', { ruleId: rule.id, substanceId })
          ).sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1))[0];
          const start = last
            ? addDays(last.periodEnd, 1)
            : addDays(yesterday, -(rule.cadenceDays - 1));
          if (addDays(start, rule.cadenceDays - 1) > yesterday) continue;
          const run = await this.runInTx(
            tctx,
            rule,
            substanceId,
            start,
            addDays(start, rule.cadenceDays - 1),
          );
          runs += 1;
          exceeded += (run.results as unknown as DetectionResult[]).filter(
            (r) => r.exceeded,
          ).length;
        }
      }
      return { runs, exceeded };
    });
  }
}
