/**
 * Jeux de données synthétiques de M2 pour les tests (calendriers, rapports).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import { SYNTH, type M2TestBed } from './setup.js';

/** Enregistre l'IBD et crée un calendrier (méthylphénidate, IBD 15 juin, 1re vente donnée). */
export async function scheduleFor(
  t: M2TestBed,
  opts: { substanceId?: UUID; ibd?: string; firstSale?: string; presentationIds?: UUID[] } = {},
) {
  const substanceId = opts.substanceId ?? SYNTH.methylphenidate;
  const ibd = opts.ibd ?? '1998-06-15';
  await t.reference.putReferenceDate(t.as('pv_specialist'), substanceId, {
    ibd,
    ibdSource: 'licensor',
    evidenceAttachmentId: SYNTH.evidence,
  });
  return t.reference.createSchedule(t.as('pv_specialist'), {
    substanceId,
    presentationIds: opts.presentationIds ?? [SYNTH.din99999901],
    anchor: 'ibd',
    anchorDate: ibd,
    firstPeriodStart: opts.firstSale ?? '2027-02-01',
    periodMonths: 12,
    defaultFormat: 'pbrer',
  });
}

/** Approuve un calendrier (défi + signature `approved` du pv_head). */
export async function approveSchedule(t: M2TestBed, scheduleId: UUID) {
  const ctx = t.as('pv_head');
  const challenge = await t.reference.approvalChallenge(ctx, scheduleId);
  return t.reference.approve(ctx, scheduleId, t.proof(ctx, challenge));
}
