/**
 * Jeux de données synthétiques de M2 pour les tests (calendriers, rapports).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import type { M2AggregateCase } from '../adapters/m1/m1-client.js';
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

/** Cas agrégé synthétique (aucune PII : identifiants, codes, dates). */
export function synthCase(
  n: number,
  opts: Partial<M2AggregateCase> & { receivedAt: string },
): M2AggregateCase {
  return {
    caseId: `019ac300-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID,
    versionNo: 1,
    day0: opts.receivedAt.slice(0, 10),
    country: 'CA',
    sourceType: 'spontaneous',
    sourceNature: 'unsolicited',
    serious: false,
    seriousnessCriteria: [],
    expectedness: 'expected',
    outcome: 'recovered',
    ageGroup: 'adult',
    sex: 'female',
    pts: [{ ptCode: 10019211, socCode: 10029205, meddraVersion: '29.1' }],
    specialSituations: [],
    suspectPresentationIds: [SYNTH.din99999901],
    suspectProductIds: [],
    nullified: false,
    ...opts,
  };
}

/**
 * RSA gelé : calendrier (1re vente 2027-02-01, IBD 15 juin) approuvé le 2027-01-15, puis gel à la
 * DLP du 2027-06-14 (horloge placée au 2027-06-15).
 */
export async function lockedReport(t: M2TestBed) {
  t.clock.set(new Date('2027-01-15T15:00:00Z'));
  const s = await scheduleFor(t);
  await approveSchedule(t, s.id as UUID);
  t.clock.set(new Date('2027-06-15T13:00:00Z'));
  await t.scheduler.tick(t.system());
  const [r] = await t.store.find('report', { scheduleId: s.id });
  if (!r) throw new Error('rapport absent');
  return r;
}

/** Douze cas synthétiques dans la période 2027-02-01 → 2027-06-14, verrouillés avant le gel. */
export function twelveCases(t: M2TestBed): M2AggregateCase[] {
  const cases = Array.from({ length: 12 }, (_, i) =>
    synthCase(i + 1, {
      receivedAt: `2027-0${2 + (i % 4)}-1${i % 9}T15:00:00.000Z`,
      country: i % 3 === 0 ? 'US' : 'CA',
      serious: i % 4 === 0,
      ...(i % 4 === 0 ? { seriousnessCriteria: ['hospitalization' as const] } : {}),
      ...(i === 5 ? { specialSituations: ['medication_error' as const] } : {}),
      ...(i === 7
        ? { outcome: 'fatal' as const, serious: true, seriousnessCriteria: ['death' as const] }
        : {}),
    }),
  );
  for (const c of cases) {
    t.m1Fake.add({
      case: c,
      substanceId: SYNTH.methylphenidate,
      lockedAt: '2027-06-10T12:00:00.000Z',
    });
  }
  return cases;
}
