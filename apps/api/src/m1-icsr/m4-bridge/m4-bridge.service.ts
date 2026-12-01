/**
 * Liens avec M4 (lot M1-33, INT-05, REQ-M1-041, REQ-M1-024) : M1 **signale**, M4 ouvre l'incident
 * RSD ou le dossier qualité. Vol, perte, détournement, contrefaçon : `icsr.case.special_situation_
 * flagged` (aussi pour une information sans effet indésirable, `caseId` absent), sans PII, avec les
 * lots ; problème de qualité : `icsr.case.quality_issue_flagged` par produit et lot. M4 n'accuse pas
 * réception (INT-05) : `m4NotifiedAt` est posé à la publication (même transaction que l'événement,
 * donc jamais une alerte perdue) et le `qp_rsd` reçoit une notification de repli sans PII ; si la
 * notification échoue, une tâche critique prend le relais. Un signalement n'est jamais publié deux
 * fois pour la même situation.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  QUALITY_ISSUE_SITUATIONS,
  icsrCaseQualityIssueFlagged,
  icsrCaseSpecialSituationFlagged,
  type QualityIssueSituation,
  type SpecialSituation,
} from '@biovigil/contracts/m1';
import type { CaseService, CaseVersionState } from '../cases/case.service.js';
import { audit, fail, m1Ref, nowIso, publish, write, type M1Platform } from '../common/platform.js';
import type { IntakeRecord, VersionSections } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';

/** Situations relevant des substances désignées (incident RSD de M4). */
export const M4_RSD_SITUATIONS: readonly SpecialSituation[] = ['diversion', 'counterfeit'];
/** Type de tâche de repli de l'alerte M4. */
export const M4_ALERT_TASK_TYPE = 'm1.m4_alert_followup';
/** Gabarit de notification du repli. */
export const M4_ALERT_TEMPLATE = 'm1.m4_safety_alert';

/** Substances et classements RSD d'un produit (référentiel de M0) ; absent : alerte sans détail. */
export type ProductRsdResolver = (
  productId: UUID,
) => Promise<{ substanceIds: UUID[]; rsdSchedules: string[] }>;

/** Résultat d'un signalement. */
export interface M4FlagResult {
  /** Situations signalées à M4 par cet appel. */
  notified: SpecialSituation[];
  /** Situations déjà signalées (aucun doublon d'événement). */
  alreadyNotified: SpecialSituation[];
}

const isQuality = (s: SpecialSituation): s is QualityIssueSituation =>
  (QUALITY_ISSUE_SITUATIONS as readonly string[]).includes(s);

/** Service des liens avec M4. */
export class M4BridgeService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly cases: CaseService,
    private readonly resolve?: ProductRsdResolver,
  ) {}

  /** Branche le crochet de l'intake (création avec situation, information non-cas). */
  attach(intakes: { onSituations: (h: never) => void }): void {
    intakes.onSituations(((
      tctx: TxRequestContext,
      intake: IntakeRecord,
      situations: readonly SpecialSituation[],
    ) => this.flagIntake(tctx, intake, situations)) as never);
  }

  /** Alerte pour une réception (avant l'existence d'un cas, ou information sans EI). */
  async flagIntake(
    tctx: TxRequestContext,
    intake: IntakeRecord,
    situations: readonly SpecialSituation[],
  ): Promise<M4FlagResult> {
    const rsd = situations.filter((s) => M4_RSD_SITUATIONS.includes(s));
    if (rsd.length === 0) return { notified: [], alreadyNotified: [] };
    await publish(this.p, tctx, icsrCaseSpecialSituationFlagged, {
      intakeId: intake.id,
      intakeReceivedAt: intake.receivedAt,
      awarenessPartyOrgId: intake.awarenessPartyOrgId,
      situations: rsd,
      substanceIds: [],
      rsdSchedules: [],
      batchLots: [],
    });
    await this.fallback(tctx, intake.intakeNumber, rsd[0] as SpecialSituation, intake.receivedAt, {
      type: 'icsr_intake',
      id: intake.id,
    });
    await audit(this.p, tctx, {
      action: 'create',
      entity: m1Ref('icsr_intake', intake.id),
      reason: 'm4_alert',
      metadata: { situations: rsd, m4: 'special_situation_flagged' },
    });
    return { notified: rsd, alreadyNotified: [] };
  }

  /**
   * `POST /cases/{id}/flags` : le spécialiste ajoute un indicateur (version brouillon) ; l'alerte
   * part dans la même transaction.
   */
  async addFlag(
    ctx: RequestContext,
    caseId: UUID,
    input: { situation: SpecialSituation; reason?: string },
  ): Promise<M4FlagResult & { caseId: UUID; versionNo: number }> {
    return write(
      this.p,
      ctx,
      'm1.case.edit',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        const st = await this.cases.state(caseId);
        const sections: VersionSections = structuredClone(st.sections);
        if (!sections.flags.some((f) => f.situation === input.situation)) {
          sections.flags.push({ situation: input.situation });
        }
        const saved = await this.cases.saveDerived(tctx, st, sections, {});
        await audit(this.p, tctx, {
          action: 'update',
          entity: m1Ref('icsr_case_version', st.version.id),
          reason: input.reason ?? `flag:${input.situation}`,
          metadata: { flag: input.situation },
        });
        const res = await this.flagCase(tctx, saved);
        return { ...res, caseId, versionNo: st.version.versionNo };
      },
    );
  }

  /** Signale à M4 les indicateurs du cas pas encore notifiés (idempotent). */
  async flagCase(tctx: TxRequestContext, st: CaseVersionState): Promise<M4FlagResult> {
    const pending = st.sections.flags.filter((f) => !f.m4NotifiedAt);
    const already = st.sections.flags.filter((f) => f.m4NotifiedAt).map((f) => f.situation);
    const relevant = pending.filter(
      (f) => M4_RSD_SITUATIONS.includes(f.situation) || isQuality(f.situation),
    );
    if (relevant.length === 0) return { notified: [], alreadyNotified: already };
    const now = nowIso(this.p.clock);
    const intake = (await this.repo.listIntakesForCase(st.case.id))[0];
    if (!intake) fail('INVALID_STATE', 'case_without_intake', { caseId: st.case.id });
    const lots = [
      ...new Set(
        st.sections.products.flatMap((pr) =>
          'dosages' in pr
            ? ((pr as { dosages?: { batchLot?: string }[] }).dosages ?? []).flatMap((d) =>
                d.batchLot ? [d.batchLot] : [],
              )
            : [],
        ),
      ),
    ];
    const rsdSituations = relevant
      .map((f) => f.situation)
      .filter((s) => M4_RSD_SITUATIONS.includes(s));
    if (rsdSituations.length > 0) {
      let substanceIds: UUID[] = [];
      let rsdSchedules: string[] = [];
      if (this.resolve) {
        for (const pr of st.sections.products) {
          if (!pr.productId) continue;
          const r = await this.resolve(pr.productId);
          substanceIds = [...new Set([...substanceIds, ...r.substanceIds])];
          rsdSchedules = [...new Set([...rsdSchedules, ...r.rsdSchedules])];
        }
      }
      await publish(this.p, tctx, icsrCaseSpecialSituationFlagged, {
        caseId: st.case.id,
        intakeId: intake.id,
        intakeReceivedAt: intake.receivedAt,
        awarenessPartyOrgId: intake.awarenessPartyOrgId,
        situations: rsdSituations,
        substanceIds,
        rsdSchedules: rsdSchedules as never,
        batchLots: lots,
      });
    }
    for (const f of relevant) {
      if (!isQuality(f.situation)) continue;
      for (const pr of st.sections.products) {
        if (!pr.productPresentationId) continue;
        const lot = lots[0];
        if (!lot) continue; // sans lot, la notification de repli demande de le préciser
        await publish(this.p, tctx, icsrCaseQualityIssueFlagged, {
          caseId: st.case.id,
          productPresentationId: pr.productPresentationId,
          batchLot: lot,
          situation: f.situation,
        });
      }
    }
    const notifiedSet = new Set(relevant.map((f) => f.situation));
    const sections: VersionSections = {
      ...st.sections,
      flags: st.sections.flags.map((f) =>
        notifiedSet.has(f.situation) ? { ...f, m4NotifiedAt: now } : f,
      ),
    };
    await this.repo.saveSections(tctx, st.version.id, sections);
    await this.fallback(
      tctx,
      st.case.caseNumber,
      relevant[0]?.situation as SpecialSituation,
      intake.receivedAt,
      { type: 'icsr_case', id: st.case.id },
    );
    await audit(this.p, tctx, {
      action: 'update',
      entity: m1Ref('icsr_case', st.case.id),
      reason: 'm4_alert',
      metadata: { situations: [...notifiedSet], batchLots: lots.length },
    });
    return { notified: [...notifiedSet], alreadyNotified: already };
  }

  /** Repli (M4 n'accuse pas) : notification du `qp_rsd` ; à défaut, tâche critique. */
  private async fallback(
    tctx: TxRequestContext,
    reference: string,
    situation: SpecialSituation,
    receivedAt: string,
    entity: { type: string; id: UUID },
  ): Promise<void> {
    const ref = m1Ref(entity.type, entity.id);
    try {
      if (!this.p.notifications) throw new Error('notifications_unavailable');
      await this.p.notifications.notify(tctx, {
        template: M4_ALERT_TEMPLATE,
        to: [{ role: 'qp_rsd' }],
        params: {
          reference: { kind: 'ref', value: reference },
          situation: { kind: 'enum', value: `m1.situations.${situation}` },
          receivedAt: { kind: 'date', value: new Date(receivedAt).toISOString() },
        },
        entity: ref,
      });
    } catch {
      await this.p.tasks.create(tctx, {
        type: M4_ALERT_TASK_TYPE,
        entity: ref,
        titleParams: { reference, situation },
        assigneeRole: 'qp_rsd',
        priority: 'critical',
      });
    }
  }
}
