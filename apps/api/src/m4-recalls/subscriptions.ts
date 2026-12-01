/**
 * Abonnements de M4 aux événements des autres modules (M4 §8 « Consommés » ; noms des
 * consommateurs = manifeste, 04 §3.3). Idempotence : `ProcessedEvent(consumer, eventId)` du bus.
 *
 * - `icsr.case.created` (`m4.complaint_case_link`) : lie le cas M1 à la plainte d'origine.
 * - `icsr.case.quality_issue_flagged` (`m4.complaint_from_icsr`) : plainte qualité `received`
 *   liée au cas (contrefaçon, défaut, produit périmé).
 * - `icsr.case.special_situation_flagged` (`m4.rsd_incident_from_icsr`, INT-05) : branché par
 *   le lot M4-14 (incidents RSD).
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import {
  icsrCaseCreated,
  icsrCaseQualityIssueFlagged,
  icsrCaseSpecialSituationFlagged,
  submissionTransmissionSent,
} from '@biovigil/contracts';
import { homologationAuthorizationStatusChanged } from '@biovigil/contracts/m5';
import { iso, type M4Platform } from './common/platform.js';
import type { M4Services } from './services.js';
import type { M4Store } from './store/store.js';

/** Catégorie de plainte d'une situation de qualité signalée par M1. */
const QUALITY_CATEGORY: Record<string, string> = {
  counterfeit: 'counterfeit_suspected',
  quality_defect: 'quality_defect',
  expired_product: 'other',
};

/** Branche les abonnements de M4 sur le bus. */
export function registerM4Subscriptions(p: M4Platform, store: M4Store, services: M4Services): void {
  p.events.subscribe('m4.complaint_case_link', icsrCaseCreated, async (evt, ctx) => {
    const ref = evt.payload.sourceRef;
    if (!ref || ref.module !== 'm4' || ref.type !== 'complaint') return;
    await services.complaints.linkM1Case(
      ctx as TxRequestContext,
      ref.id as UUID,
      evt.payload.caseId as UUID,
    );
  });

  p.events.subscribe('m4.complaint_from_icsr', icsrCaseQualityIssueFlagged, async (evt, ctx) => {
    const tctx = ctx as TxRequestContext;
    const lots = await store.find(
      'm4Lot',
      {
        productPresentationId: evt.payload.productPresentationId as UUID,
        lotNumber: evt.payload.batchLot,
      },
      tctx,
    );
    const existing = await store.find(
      'm4Complaint',
      { m1CaseId: evt.payload.caseId as UUID },
      tctx,
    );
    if (existing.length > 0) return;
    await services.complaints.createInTx(tctx, {
      receivedAt: iso(evt.occurredAt),
      channel: 'web',
      reporterType: 'other',
      productPresentationId: evt.payload.productPresentationId as UUID,
      ...(lots[0] ? { lotId: lots[0].id } : {}),
      category: (QUALITY_CATEGORY[evt.payload.situation] ?? 'other') as 'other',
      // Aucune PII : la description renvoie au cas M1 (le détail se lit par l'API de M1).
      description: `Problème de qualité signalé par M1 (situation : ${evt.payload.situation}).`,
      hasAdverseEvent: false,
      m1CaseId: evt.payload.caseId as UUID,
    });
  });

  // INT-05 : vol, perte, détournement ou contrefaçon d'une substance désignée signalé par M1 →
  // incident RSD `detected` immédiat (knowledge_at = intakeReceivedAt) ; échéances 24 h et 72 h.
  p.events.subscribe(
    'm4.rsd_incident_from_icsr',
    icsrCaseSpecialSituationFlagged,
    async (evt, ctx) => {
      await services.rsd.fromM1Alert(ctx as TxRequestContext, {
        ...(evt.payload.caseId ? { caseId: evt.payload.caseId as UUID } : {}),
        intakeId: evt.payload.intakeId as UUID,
        intakeReceivedAt: evt.payload.intakeReceivedAt,
        situations: evt.payload.situations,
        substanceIds: evt.payload.substanceIds as UUID[],
        rsdSchedules: evt.payload.rsdSchedules,
      });
    },
  );

  // REQ-M4-053 (RSD 85(2)) : licence RSD expirée sans renouvellement ou révoquée → rapport final
  // dans les 3 mois, avec l'inventaire physique à cette date.
  p.events.subscribe(
    'm4.rsd_licence_final_report',
    homologationAuthorizationStatusChanged,
    async (evt, ctx) => {
      const { authorizationId, from, to, at } = evt.payload;
      if (!['expired', 'cancelled'].includes(to) || ['expired', 'cancelled'].includes(from)) return;
      await services.monthly.onLicenceEnded(ctx as TxRequestContext, authorizationId as UUID, at);
    },
  );

  // Envoi consigné par M6 (mode paquet : enregistrement manuel de la preuve) → échéances `met`.
  p.events.subscribe('m4.submission_sent', submissionTransmissionSent, async (evt, ctx) => {
    const sentAt = evt.payload.sentAt ?? evt.occurredAt;
    const tctx = ctx as TxRequestContext;
    const id = evt.payload.submissionId as UUID;
    for (const handler of services.submissionHandlers()) {
      if (await handler(tctx, id, sentAt)) return;
    }
  });
}
