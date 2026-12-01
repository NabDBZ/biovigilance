/**
 * Contrôle qualité du tri (lot M3-13 ; spec §3.1 étape 11, REQ-M3-004) :
 * - chaque mois (1er du mois, passe quotidienne), échantillon des décisions L1 `not_relevant` du
 *   mois précédent : 10 % (`m3.qc.sample_rate`, valeur prudente du manifeste ; paramètre non
 *   booléen sans lecteur au contrat : demande §8), au moins 20 notices (toutes s'il y en a moins),
 *   tirage déterministe ; échéance `M3_LIT_QC_SAMPLE` (10 j) ;
 * - revue **à l'aveugle** par un second réviseur, **différent de l'auteur** de la décision L1
 *   (séparation des tâches bloquante) ; taux de désaccord ;
 * - désaccord sur un cas potentiel (`potential_icsr`, `needs_full_text`) : la décision L1 est
 *   remplacée (réexamen) et la paire revient en file L1.
 *
 * @packageDocumentation
 */
import type { IsoDate, RequestContext, UUID } from '@biovigil/contracts';
import {
  M3_FEATURE_FLAGS,
  addDays,
  m3QcDecisionBodySchema,
  m3QcSampleQuerySchema,
  torontoDateOf,
} from '@biovigil/contracts/m3';
import { meetM3, scheduleM3 } from '../common/deadlines.js';
import {
  audit,
  json,
  m3Fail,
  m3Ref,
  nowIso,
  parseM3Input,
  sha256Hex,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { ScreeningRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

/** Taille minimale de l'échantillon. */
export const M3_QC_MIN_SAMPLE = 20;
/** Taux d'échantillonnage (valeur prudente du manifeste, QO 7). */
export const M3_QC_SAMPLE_RATE = Number(
  M3_FEATURE_FLAGS.find((f) => f.key === 'm3.qc.sample_rate')?.prudentDefault ?? 0.1,
);

/** Identifiant stable de l'échantillon d'un mois (UUID dérivé du mois). */
export function qcSampleId(month: string): UUID {
  const h = sha256Hex(`m3-qc-sample:${month}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}` as UUID;
}

/** Mois précédent (`AAAA-MM`) d'une date. */
export function previousMonth(date: IsoDate): string {
  return addDays(`${date.slice(0, 7)}-01`, -1).slice(0, 7);
}

const POTENTIAL = new Set(['potential_icsr', 'needs_full_text']);

/** Service du contrôle qualité. */
export class QcService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  private async decisionsOf(month: string): Promise<ScreeningRow[]> {
    return (
      await this.store.list('screenings', { level: 'L1', l1Decision: 'not_relevant' })
    ).filter(
      (s) =>
        torontoDateOf(s.decidedAt).slice(0, 7) === month &&
        (s.supersededById === null || s.qcSampled),
    );
  }

  /** Tire l'échantillon d'un mois (idempotent). */
  async draw(ctx: RequestContext, month: string, runDate: IsoDate): Promise<ScreeningRow[]> {
    const all = await this.decisionsOf(month);
    const already = all.filter((s) => s.qcSampled);
    if (already.length > 0) return already;
    const rate = await this.rate();
    const size = Math.min(all.length, Math.max(M3_QC_MIN_SAMPLE, Math.ceil(all.length * rate)));
    const picked = [...all]
      .sort((a, b) => sha256Hex(`${month}:${a.id}`).localeCompare(sha256Hex(`${month}:${b.id}`)))
      .slice(0, size);
    if (picked.length === 0) return [];
    await this.p.transactions.run(ctx, async (tctx) => {
      for (const s of picked)
        await this.store.update(tctx, 'screenings', { ...s, qcSampled: true });
      const id = qcSampleId(month);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m3Ref('m3_qc_sample', id),
        after: json({ month, rate, screeningIds: picked.map((s) => s.id) }),
      });
      await scheduleM3(this.p, tctx, 'M3_LIT_QC_SAMPLE', m3Ref('m3_qc_sample', id), runDate, {
        ownerRole: 'qa',
      });
    });
    return picked.map((s) => ({ ...s, qcSampled: true }));
  }

  /**
   * Taux d'échantillonnage : valeur approuvée de `m3.qc.sample_rate` (nombre dans ]0, 1]), sinon
   * valeur prudente du manifeste (demande 2026-11-29-m3-montage-api §8).
   */
  async rate(): Promise<number> {
    try {
      const v = await this.p.settings.value('m3.qc.sample_rate');
      return typeof v === 'number' && v > 0 && v <= 1 ? v : M3_QC_SAMPLE_RATE;
    } catch {
      return M3_QC_SAMPLE_RATE;
    }
  }

  /** Passe quotidienne, 1er du mois : échantillon du mois précédent. */
  async monthly(ctx: RequestContext, runDate: IsoDate): Promise<boolean> {
    return (await this.draw(ctx, previousMonth(runDate), runDate)).length > 0;
  }

  /** `GET /qc/samples?month` (aveugle : identifiants des décisions seulement). */
  async sample(ctx: RequestContext, query: unknown) {
    const { month } = parseM3Input(m3QcSampleQuerySchema, query);
    await this.p.authz.assert(ctx, 'm3.qc.review');
    const sampled = (await this.decisionsOf(month)).filter((s) => s.qcSampled);
    return {
      month,
      rate: await this.rate(),
      screeningIds: sampled.map((s) => s.id),
      reviewed: sampled.filter((s) => s.qcAt !== null).length,
    };
  }

  /** Statistiques d'un mois (taux de désaccord, réexamens). */
  async stats(month: string) {
    const sampled = (await this.decisionsOf(month)).filter((s) => s.qcSampled);
    const reviewed = sampled.filter((s) => s.qcAt !== null);
    const disagree = reviewed.filter((s) => s.qcAgree === false);
    return {
      month,
      sampled: sampled.length,
      reviewed: reviewed.length,
      disagreements: disagree.length,
      disagreementRate: reviewed.length ? disagree.length / reviewed.length : null,
      reexamined: disagree.filter((s) => POTENTIAL.has(s.qcDecision ?? '')).length,
    };
  }

  /** `POST /qc/samples` : décision du second réviseur. */
  async decide(ctx: RequestContext, body: unknown): Promise<ScreeningRow> {
    const input = parseM3Input(m3QcDecisionBodySchema, body);
    return write(this.p, ctx, 'm3.qc.review', undefined, async (tctx) => {
      const s = await this.store.get('screenings', input.screeningId as UUID);
      if (!s || !s.qcSampled)
        m3Fail('NOT_FOUND', 'qc_sample_not_found', { screeningId: input.screeningId });
      if (s.reviewerId === ctx.actor.id)
        m3Fail('FORBIDDEN', 'segregation_of_duties', { rule: 'qc_reviewer_not_author' });
      if (s.qcAt) m3Fail('INVALID_STATE', 'qc_already_reviewed');
      const agree = input.qcDecision === s.l1Decision;
      const reexamine = !agree && POTENTIAL.has(input.qcDecision);
      const after: ScreeningRow = {
        ...s,
        qcReviewerId: ctx.actor.id,
        qcDecision: input.qcDecision,
        qcAgree: agree,
        qcAt: nowIso(this.p),
        // Réexamen : la décision L1 est remplacée (marqueur auto-référencé) → retour en file L1.
        supersededById: reexamine ? s.id : s.supersededById,
      };
      await this.store.update(tctx, 'screenings', after);
      await audit(this.p, tctx, {
        action: 'verify_second_person',
        entity: m3Ref('m3_screening', s.id),
        before: json({ qcAt: null }),
        after: json({ qcDecision: after.qcDecision, qcAgree: agree, reexamine }),
      });
      const month = torontoDateOf(s.decidedAt).slice(0, 7);
      const pending = (await this.decisionsOf(month)).filter(
        (x) => x.qcSampled && x.qcAt === null && x.id !== s.id,
      );
      if (pending.length === 0)
        await meetM3(this.p, tctx, m3Ref('m3_qc_sample', qcSampleId(month)), 'M3_LIT_QC_SAMPLE', {
          ref: month,
        });
      return after;
    });
  }
}
