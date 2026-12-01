// M1-26 : échéances M1 — tests calendaires par tableaux (changement d'heure, fin d'année, année
// bissextile, jour 0 à 23 h 30 HE, suivi le jour même, amendement sans nouveau jour 0), délais
// d'entente plafonnés, jalons internes, dérogation signée, ACK, suivis, grossesse, RSD.
// REQ-M1-002, 003, 005, 014, 015, 017, 025, 026, 039, 041. Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { M1_DEADLINE_RULES } from '@biovigil/contracts/m1';
import { describe, expect, it } from 'vitest';
import { dump } from '../test-support/canary.js';
import {
  SYNTH_TERMS,
  activeRsi,
  caseWithSections,
  confirmTriage,
  fullSections,
  toTriage,
} from '../test-support/cases.js';
import { SYNTH_LICENSOR_PARTNER, createM1TestBed, type M1TestBed } from '../test-support/setup.js';
import type { SdeaTermsRecord } from '../store/model.js';
import {
  HC_15D_RULES,
  endOfDayPlus,
  followupAttemptDates,
  internalMilestones,
  partnerDays,
  sdeaInForce,
} from './m1-deadlines.service.js';

const CASE = '019acb00-0000-7000-9000-0000000aa001' as UUID;
const ms = (s: string) => Date.parse(s);

/**
 * Échéance effective selon le moteur pur (`DeadlineService.compute`) pour l'entrée réellement
 * transmise à `schedule` : le simulacre M0-08 ignore `notAfter` à la planification, alors que
 * `PrismaDeadlineService` l'applique (écart signalé à M0).
 */
function spySchedules(t: M1TestBed) {
  const inputs: Parameters<M1TestBed['platform']['deadlines']['schedule']>[1][] = [];
  const original = t.platform.deadlines.schedule.bind(t.platform.deadlines);
  t.platform.deadlines.schedule = async (ctx, input) => {
    inputs.push(input);
    return original(ctx, input);
  };
  return {
    inputs,
    effectiveDue: (rule: string) => {
      const input = inputs.filter((i) => i.rule === rule).at(-1)!;
      const def = M1_DEADLINE_RULES.find((r) => r.code === rule)!;
      return t.platform.deadlines.compute(def, input).dueAt;
    },
  };
}

function schedule(t: M1TestBed, rule: string, day0At: string, opts: { notAfter?: string } = {}) {
  return t.core.transactions.run(t.as('pv_specialist'), (tctx) =>
    t.scheduler.scheduleRule(tctx, CASE, rule, day0At, opts),
  );
}

const terms = (over: Partial<SdeaTermsRecord> = {}): SdeaTermsRecord => ({
  id: '019acb00-0000-7000-9000-0000000ab001' as UUID,
  partnerId: SYNTH_LICENSOR_PARTNER,
  agreementDocumentId: '019acb00-0000-7000-9000-0000000ab002' as UUID,
  effectiveFrom: '2026-01-01T05:00:00.000Z',
  productIds: [],
  inboundSeriousDays: 2,
  inboundNonSeriousDays: 30,
  outboundSeriousDays: 2,
  outboundNonSeriousDays: 30,
  dayType: 'calendar',
  exchangeFormat: 'e2b_r3',
  literatureOwner: 'biomed',
  foreignCasesScope: 'SYNTH',
  reconciliationFrequency: 'monthly',
  ...over,
});

describe('M1-26 calcul calendaire des 15 jours (America/Toronto, aucun report)', () => {
  it.each([
    [
      'jour 0 HNE, échéance HAE (passage à l’heure avancée)',
      '2027-03-02T20:00:00Z',
      '2027-03-17T23:59:59-04:00',
    ],
    [
      'jour 0 à 23 h 30 HE (04 h 30 UTC le lendemain)',
      '2027-03-03T04:30:00Z',
      '2027-03-17T23:59:59-04:00',
    ],
    [
      'jour 0 HAE, échéance HNE (retour à l’heure normale)',
      '2027-10-25T14:00:00Z',
      '2027-11-09T23:59:59-05:00',
    ],
    ['fin d’année', '2027-12-20T15:00:00Z', '2028-01-04T23:59:59-05:00'],
    ['année bissextile (29 février compté)', '2028-02-20T15:00:00Z', '2028-03-06T23:59:59-05:00'],
    [
      'échéance un samedi : aucun report (Q-07)',
      '2027-03-05T15:00:00Z',
      '2027-03-20T23:59:59-04:00',
    ],
  ])('@REQ-M1-002 @REQ-M1-005 %s', async (_l, day0At, due) => {
    const t = createM1TestBed('2028-03-01T00:00:00Z');
    const d = await schedule(t, 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', day0At);
    expect(ms(d.dueAt)).toBe(ms(due));
  });

  it('applique 15 jours à toutes les règles de déclaration accélérée', async () => {
    const t = createM1TestBed();
    for (const rule of HC_15D_RULES) {
      const d = await schedule(t, rule, '2027-03-02T20:00:00Z');
      expect(ms(d.dueAt), rule).toBe(ms('2027-03-17T23:59:59-04:00'));
    }
  });

  it('est idempotent sur (règle, cas, jour 0) et refuse un code hors manifeste', async () => {
    const t = createM1TestBed();
    const a = await schedule(t, 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', '2027-03-02T20:00:00Z');
    const b = await schedule(t, 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', '2027-03-02T21:00:00Z');
    expect(b.id).toBe(a.id);
    expect(
      dump(
        await schedule(t, 'M1_HC_DOWNGRADE_STOP', '2027-03-02T20:00:00Z').catch((e: unknown) => e),
      ),
    ).toContain('unknown_m1_rule');
  });

  it('@REQ-M1-014 suivi reçu le jour même : nouvelle échéance distincte (nouveau jour 0)', async () => {
    const t = createM1TestBed();
    const initial = await schedule(t, 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', '2027-03-02T15:00:00Z');
    const fu = await schedule(t, 'M1_HC_SIGNIFICANT_FOLLOWUP_15D', '2027-03-02T22:00:00Z');
    expect(fu.id).not.toBe(initial.id);
    expect(fu.dueAt).toBe(initial.dueAt);
  });

  it('délais internes, ACK et nouvel envoi plafonné par l’échéance d’origine', async () => {
    const t = createM1TestBed();
    expect(
      ms((await schedule(t, 'M1_HC_AMENDMENT_INTERNAL_30D', '2027-03-04T15:00:00Z')).dueAt),
    ).toBe(ms('2027-04-03T23:59:59-04:00'));
    expect(
      ms((await schedule(t, 'M1_HC_NULLIFICATION_INTERNAL_15D', '2027-03-04T15:00:00Z')).dueAt),
    ).toBe(ms('2027-03-19T23:59:59-04:00'));
    const spy = spySchedules(t);
    const ctx = t.as('pv_head');
    const ack = await t.core.transactions.run(ctx, (tctx) =>
      t.scheduler.scheduleAckExpected(tctx, CASE, '2027-03-05T15:00:00Z'),
    );
    // 2 jours ouvrables comptés en jours civils tant que le flag n'est pas approuvé (prudent).
    expect(ms(ack.dueAt)).toBe(ms('2027-03-07T23:59:59-05:00'));
    await t.core.transactions.run(ctx, (tctx) =>
      t.scheduler.scheduleAckRejectResubmit(
        tctx,
        CASE,
        '2027-03-17T14:00:00Z',
        '2027-03-17T23:59:59-04:00',
      ),
    );
    expect(ms(spy.effectiveDue('M1_HC_ACK_REJECT_RESUBMIT_1BD'))).toBe(
      ms('2027-03-17T23:59:59-04:00'),
    );
  });

  it('@REQ-M1-014 @REQ-M1-026 tentatives de suivi, issue de grossesse, @REQ-M1-041 alerte RSD en 4 h', async () => {
    const t = createM1TestBed();
    const ctx = t.as('pv_specialist');
    const fu = await t.core.transactions.run(ctx, (tctx) =>
      t.scheduler.scheduleFollowupAttempts(tctx, CASE, '2027-03-02T20:00:00Z'),
    );
    expect(ms(fu.deadline.dueAt)).toBe(ms('2027-03-05T23:59:59-05:00'));
    expect(fu.attempts.map(ms)).toEqual(
      ['2027-03-05T23:59:59-05:00', '2027-03-16T23:59:59-04:00', '2027-03-30T23:59:59-04:00'].map(
        ms,
      ),
    );
    expect(followupAttemptDates('2027-03-02T20:00:00Z')).toEqual(fu.attempts);
    const preg = await t.core.transactions.run(ctx, (tctx) =>
      t.scheduler.schedulePregnancyOutcome(tctx, CASE, '2027-08-15'),
    );
    expect(ms(preg.dueAt)).toBe(ms('2027-09-14T23:59:59-04:00'));
    const rsd = await t.core.transactions.run(ctx, (tctx) =>
      t.scheduler.scheduleRsdAlert(tctx, CASE, '2027-03-04T15:00:00Z'),
    );
    expect(ms(rsd.dueAt)).toBe(ms('2027-03-04T19:00:00Z'));
  });

  it('jalons internes J+1, J+10, J+13 en fin de journée HE', () => {
    expect(internalMilestones('2027-03-02T20:00:00Z')).toEqual({
      triage: endOfDayPlus('2027-03-02', 1),
      medicalReview: endOfDayPlus('2027-03-02', 10),
      readyToSubmit: endOfDayPlus('2027-03-02', 13),
    });
    expect(ms(endOfDayPlus('2027-03-02', 13))).toBe(ms('2027-03-15T23:59:59-04:00'));
  });
});

describe('M1-26 délais d’entente avec les concédants (REQ-M1-017, Q-08)', () => {
  it('retient le plus court entre l’entente et la valeur prudente du manifeste', () => {
    expect(partnerDays('outbound_serious', undefined, true)).toBe(2);
    expect(partnerDays('outbound_serious', terms({ outboundSeriousDays: 1 }), true)).toBe(1);
    expect(partnerDays('outbound_serious', terms({ outboundSeriousDays: 5 }), true)).toBe(2);
    expect(partnerDays('outbound_nonserious', terms({ outboundNonSeriousDays: 15 }), false)).toBe(
      15,
    );
    expect(partnerDays('inbound', terms({ inboundSeriousDays: 1 }), true)).toBe(1);
    expect(partnerDays('inbound', terms(), false)).toBe(2);
  });

  it('choisit l’entente en vigueur', () => {
    const old = terms({ effectiveTo: '2027-01-01T05:00:00.000Z' });
    const next = terms({
      id: '019acb00-0000-7000-9000-0000000ab009' as UUID,
      effectiveFrom: '2027-01-01T05:00:00.000Z',
    });
    expect(sdeaInForce([old, next], '2026-06-01T00:00:00Z')?.id).toBe(old.id);
    expect(sdeaInForce([old, next], '2027-06-01T00:00:00Z')?.id).toBe(next.id);
    expect(sdeaInForce([], '2027-06-01T00:00:00Z')).toBeUndefined();
  });

  it('plafonne l’échéance sortante grave au délai plus court de l’entente (1 jour)', async () => {
    const t = createM1TestBed();
    const spy = spySchedules(t);
    await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.repo.saveSdeaTerms(tctx, terms({ outboundSeriousDays: 1 })),
    );
    await activeRsi(t, { terms: [{ ptCode: SYNTH_TERMS.somnolence.ptCode }] });
    const st = await caseWithSections(t);
    await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.repo.updateCase(tctx, { ...st.case, licensorPartnerId: SYNTH_LICENSOR_PARTNER }),
    );
    await toTriage(t, st.case.id);
    const r = await confirmTriage(t, st.case.id);
    expect(r.decisions.find((d) => d.destination === 'LICENSOR')?.deadlineId).toBeDefined();
    expect(ms(spy.effectiveDue('M1_PARTNER_OUTBOUND_SERIOUS'))).toBe(
      ms('2027-03-05T23:59:59-05:00'),
    );
  });
});

describe('M1-26 jalons internes et dérogation M1_HC_DOWNGRADE_STOP', () => {
  it('crée les tâches de jalons rattachées à l’échéance de 15 jours', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toTriage(t, st.case.id);
    const r = await confirmTriage(t, st.case.id);
    const deadlineId = r.decisions[0]!.deadlineId!;
    const queue = await t.biz.tasks.myQueue(t.as('pv_head'), { includeRoleQueues: true });
    const all = [
      ...queue.items,
      ...(await t.biz.tasks.myQueue(t.as('pv_specialist'), { includeRoleQueues: true })).items,
      ...(await t.biz.tasks.myQueue(t.as('medical_reviewer'), { includeRoleQueues: true })).items,
    ].filter((x) => x.type.startsWith('m1.milestone.'));
    expect(all.map((x) => x.type).sort()).toEqual([
      'm1.milestone.medical_review',
      'm1.milestone.ready_to_submit',
      'm1.milestone.triage',
    ]);
    expect(all.every((x) => x.deadline?.id === deadlineId)).toBe(true);
  });

  it('@REQ-M1-014 cas reclassé non grave avant soumission : échéance fermée « waived », signée par pv_head', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(
      t,
      fullSections({
        reactions: [
          {
            ...(fullSections().reactions as Record<string, unknown>[])[0],
            seriousnessSource: 'company',
          },
        ],
      }),
    );
    await toTriage(t, st.case.id);
    const first = await confirmTriage(t, st.case.id);
    const deadlineId = first.decisions[0]!.deadlineId!;
    // Reclassement (gravité de l'entreprise seulement : le déclarant n'avait pas qualifié de grave).
    await t.core.transactions.run(t.as('pv_head'), async (tctx) => {
      const s = await t.cases.state(st.case.id);
      await t.cases.saveDerived(tctx, s, s.sections, { isSerious: false });
    });
    const ctx = t.as('pv_head');
    const justification = 'SYNTH reclassé non grave après revue médicale';
    await expect(
      t.scheduler.downgradeWaiverChallenge(
        t.as('pv_specialist'),
        st.case.id,
        deadlineId,
        justification,
      ),
    ).rejects.toThrow();
    const c = await t.scheduler.downgradeWaiverChallenge(
      ctx,
      st.case.id,
      deadlineId,
      justification,
    );
    const idToken = t.biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: t.biz.esign.nonceOf(c.challengeId) ?? '',
    });
    expect(
      dump(
        await t.scheduler
          .waiveAfterDowngrade(ctx, st.case.id, deadlineId, 'autre motif', {
            challengeId: c.challengeId,
            idToken,
          })
          .catch((e: unknown) => e),
      ),
    ).toContain('HASH_MISMATCH');
    const c2 = await t.scheduler.downgradeWaiverChallenge(
      ctx,
      st.case.id,
      deadlineId,
      justification,
    );
    const idToken2 = t.biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: t.biz.esign.nonceOf(c2.challengeId) ?? '',
    });
    const w = await t.scheduler.waiveAfterDowngrade(ctx, st.case.id, deadlineId, justification, {
      challengeId: c2.challengeId,
      idToken: idToken2,
    });
    expect(w.status).toBe('waived');
    expect(dump(t.core.audit.all())).toContain('M1_HC_DOWNGRADE_STOP');
  });

  it('@REQ-M1-039 ACK AA/CA : M1 marque lui-même l’échéance « met » (preuve submission_ack)', async () => {
    const t = createM1TestBed();
    const d = await schedule(t, 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', '2027-03-02T20:00:00Z');
    const met = await t.core.transactions.run(t.as('pv_head'), (tctx) =>
      t.scheduler.markAcknowledged(tctx, d.id, 'ack:SYNTH-B-1'),
    );
    expect(met.status).toBe('met');
    await expect(
      t.core.transactions.run(t.as('pv_head'), (tctx) =>
        t.platform.deadlines.markMet(tctx, d.id, { kind: 'entity_state', ref: 'x' }),
      ),
    ).rejects.toThrow();
  });
});
