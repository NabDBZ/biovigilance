/**
 * Aides de test des autorisations de M5 (données synthétiques).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { M5AuthEvent, M5AuthSubtype } from '@biovigil/contracts/m5';
import { dayToDate } from '../common/dates.js';
import { newId } from '../common/platform.js';
import type { LicensorDealRow } from '../store/store.js';
import type { M5TestBed } from './setup.js';

/** Document synthétique (lettre, LoA). */
export const SYNTH_DOC = '019acb00-0000-7000-9000-0000005d0c01' as UUID;

/** Crée une autorisation et lui applique une suite d'événements. */
export async function authorizationAt(
  t: M5TestBed,
  input: {
    subtype: M5AuthSubtype;
    presentationIds?: string[];
    substanceIds?: string[];
    plannedSubmissionAt?: string;
    events?: { event: M5AuthEvent; at?: string; number?: string; expiresAt?: string }[];
  },
  ctx: RequestContext = t.as('regulatory_affairs'),
) {
  let v = await t.authorizations.create(ctx, {
    subtype: input.subtype,
    presentationIds: input.presentationIds ?? [],
    scenario: 'D',
    authority: 'HC_PDD',
    substanceIds: input.substanceIds ?? [],
    ...(input.plannedSubmissionAt ? { plannedSubmissionAt: input.plannedSubmissionAt } : {}),
  });
  for (const e of input.events ?? []) {
    v = await t.authorizations.transition(ctx, v.id, {
      event: e.event,
      ...(e.at ? { at: e.at } : {}),
      ...(e.number ? { number: e.number, numberConfirmation: e.number } : {}),
      ...(e.expiresAt ? { expiresAt: e.expiresAt } : {}),
      ...(['issue', 'refuse'].includes(e.event) ? { documentId: SYNTH_DOC } : {}),
    });
  }
  return v;
}

/** Statut de petite entreprise actif sur [from, to[. */
export async function smeStatus(t: M5TestBed, from: string, to: string) {
  return authorizationAt(t, {
    subtype: 'small_business_status',
    events: [
      { event: 'start' },
      { event: 'submit', at: `${from}T12:00:00Z` },
      { event: 'acknowledge', at: `${from}T12:00:00Z` },
      { event: 'accept', at: `${from}T12:00:00Z` },
      {
        event: 'issue',
        at: `${from}T12:00:00Z`,
        number: 'SYNTH-PME-1',
        expiresAt: `${to}T04:00:00Z`,
      },
      { event: 'activate', at: `${from}T12:00:00Z` },
    ],
  });
}

/** Fiche concédant synthétique à une étape donnée (écrite directement dans le dépôt). */
export async function dealAt(
  t: M5TestBed,
  productId: string,
  stage: LicensorDealRow['stage'],
): Promise<LicensorDealRow> {
  const now = t.clock.now();
  const signed = stage === 'agreement_signed' || stage === 'loa_received';
  const row: LicensorDealRow = {
    id: newId(t.clock),
    partnerId: null,
    candidateName: 'SYNTH Concédant',
    productId,
    profile: 'unknown',
    stage,
    priority: 3,
    licensorDrugCodes: [],
    licensorDins: [],
    manufacturesInCanada: null,
    mraCountry: null,
    ndaSignedAt: null,
    loiSignedAt: null,
    offerSupplyPricePct: null,
    offerRoyaltyPct: null,
    offerUpfrontCad: null,
    offerMilestonesCad: null,
    offerTermYears: null,
    offerExclusivityQc: null,
    offerMinQty: null,
    offerErosionClause: null,
    agreementSignedAt: signed ? dayToDate('2027-01-15') : null,
    agreementDocumentId: signed ? SYNTH_DOC : null,
    loaReceivedAt: stage === 'loa_received' ? dayToDate('2027-02-01') : null,
    loaDocumentId: stage === 'loa_received' ? SYNTH_DOC : null,
    nextStep: null,
    nextStepDueAt: null,
    ownerUserId: null,
    abandonReason: null,
    bdppVerifiedSearchId: null,
    correctionNote: null,
    deletedAt: null,
    deletedReason: null,
    createdAt: now,
    updatedAt: now,
  };
  await t.core.transactions.run(t.as('regulatory_affairs'), (tctx) =>
    t.store.deals.save(tctx, row),
  );
  return row;
}
