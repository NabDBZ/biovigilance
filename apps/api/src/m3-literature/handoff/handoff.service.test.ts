// M3-10 : transmission à M1 (DC-M3-01, INT-06) et liens retour (REQ-M3-009, 010, 011).
// M1 simulé ; reprise après panne sans doublon.
import { icsrCaseCreated, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { M1UnavailableError } from '../adapters/m1/m1.port.js';
import { HttpM3M1Port } from '../adapters/m1/http.js';
import { articleInL2, confirmOutcome } from '../test-support/helpers.js';
import { SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';
import { BRAND_UNIDENTIFIED_MENTION } from './handoff.service.js';

const sub = SYNTH_SUBSTANCES.methadone;

async function confirmedCase(t: Awaited<ReturnType<typeof createM3TestBed>>) {
  const { article, spec } = await articleInL2(t, sub, { retrievedAt: '2027-02-03T07:00:00Z' });
  const [o] = await t.outcomes.propose(spec, article.id, [
    {
      substanceId: sub,
      type: 'valid_case',
      patientIndex: 1,
      patientDescriptor: 'femme, 61 ans',
      summary: 'Allongement du QT (synthétique)',
    },
  ]);
  return { article, outcome: o!, spec };
}

describe('M3-10 transmission à M1', () => {
  it('REQ-M3-010 : confirmation → POST from-literature avec le jour 0 ; lien, événement, échéance satisfaite', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const { outcome } = await confirmedCase(t);
    const c = await confirmOutcome(t, outcome.id);
    expect(t.m1.calls).toHaveLength(1);
    expect(t.m1.calls[0]).toMatchObject({
      m3OutcomeId: outcome.id,
      day0: '2027-02-03',
      day0Basis: 'search_run_date',
      presumedOwnProduct: true,
      patientIndex: '1',
      reactionsVerbatim: ['Allongement du QT (synthétique)'],
    });
    expect(c).toMatchObject({ handoffStatus: 'sent' });
    expect(c.m1CaseId).not.toBeNull();
    expect(t.core.events.published('literature.case.handed_off')[0]?.payload).toEqual({
      outcomeId: outcome.id,
      m1CaseId: c.m1CaseId,
    });
    const dl = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_article_outcome',
      id: outcome.id,
    });
    expect(dl[0]).toMatchObject({ rule: 'M3_LIT_CASE_HANDOFF', status: 'met' });
    expect(Date.parse(dl[0]!.dueAt)).toBe(Date.parse('2027-02-05T23:59:59-05:00'));
    expect(await t.handoff.handoffRoute(t.as('pv_specialist'), outcome.id)).toEqual({
      m1CaseId: c.m1CaseId,
    });
    expect(t.m1.calls).toHaveLength(1);
  });

  it('REQ-M3-011 : marque non identifiée → mention transmise à M1', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const { outcome } = await confirmedCase(t);
    await confirmOutcome(t, outcome.id);
    expect(t.m1.calls[0]?.literatureReference.citation).toContain(BRAND_UNIDENTIFIED_MENTION);
  });

  it('M1 indisponible : échec, file de réessai, reprise sans doublon', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const { outcome } = await confirmedCase(t);
    t.m1.failNext = 2;
    const c = await confirmOutcome(t, outcome.id);
    expect(c).toMatchObject({
      handoffStatus: 'failed',
      handoffError: 'm1.unavailable',
      m1CaseId: null,
    });
    await expect(t.handoff.handoffRoute(t.as('pv_specialist'), outcome.id)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    t.clock.set(new Date('2027-02-04T07:00:00Z'));
    await t.daily.daily('2027-02-04');
    const after = await t.store.get('outcomes', outcome.id);
    expect(after).toMatchObject({ handoffStatus: 'sent', handoffAttempts: 3 });
    expect(t.m1.calls).toHaveLength(1);
  });

  it('revue de doublon chez M1 : lien par icsr.case.created (sourceRef = issue M3)', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const { outcome } = await confirmedCase(t);
    t.m1.nextStatus = 'duplicate_review';
    const c = await confirmOutcome(t, outcome.id);
    expect(c).toMatchObject({ handoffStatus: 'sent', m1CaseId: null });
    expect(t.core.events.published('literature.case.handed_off')).toHaveLength(0);
    const caseId = '019ad3e0-0000-7000-8000-000000000001' as UUID;
    await t.core.transactions.run(t.core.ctx, (tctx) =>
      t.core.events.forModule('m1').publish(tctx, icsrCaseCreated, {
        caseId,
        caseNumber: 'BIO-ICSR-2027-000042',
        productIds: [],
        day0At: '2027-02-03T05:00:00.000Z',
        isControlledSubstance: true,
        sourceRef: { module: 'm3', type: 'm3_article_outcome', id: outcome.id },
      }),
    );
    await t.core.flush();
    expect(await t.store.get('outcomes', outcome.id)).toMatchObject({ m1CaseId: caseId });
    expect(t.core.events.published('literature.case.handed_off')).toHaveLength(1);
  });

  it('adaptateur HTTP M1 : contrat validé ; 5xx → M1 indisponible', async () => {
    const calls: { url: string; body?: string }[] = [];
    let status = 503;
    const port = new HttpM3M1Port({
      baseUrl: 'http://m1.synth',
      authHeaders: async () => ({ authorization: 'Bearer synthetic' }),
      fetch: async (url, init) => {
        calls.push({ url, ...(init.body ? { body: init.body } : {}) });
        return {
          status,
          json: async () =>
            url.includes('search')
              ? []
              : {
                  intakeId: '019ad3e0-0000-7000-8000-000000000002',
                  intakeNumber: 'BIO-INT-2027-000001',
                  caseId: '019ad3e0-0000-7000-8000-000000000003',
                  caseNumber: 'BIO-ICSR-2027-000001',
                  status: 'created',
                },
        };
      },
    });
    const t = await createM3TestBed();
    const body = {
      m3OutcomeId: '019ad3e0-0000-7000-8000-000000000004',
      substanceId: sub,
      presentationIds: [],
      presumedOwnProduct: true,
      day0: '2027-02-03',
      day0Basis: 'search_run_date' as const,
      literatureReference: { citation: 'Synthetic. 2027', isConferenceAbstract: false },
      primarySourceAuthor: { lastName: 'Synth' },
      patientIndex: '1',
      patientDescriptor: 'patient 1',
      reactionsVerbatim: ['x'],
    };
    await expect(port.createCaseFromLiterature(t.core.ctx, body)).rejects.toBeInstanceOf(
      M1UnavailableError,
    );
    status = 201;
    await expect(port.createCaseFromLiterature(t.core.ctx, body)).resolves.toMatchObject({
      status: 'created',
    });
    expect(calls[0]?.url).toBe('http://m1.synth/api/v1/m1/cases/from-literature');
    expect(await port.searchCases(t.core.ctx, { doi: '10.9999/synthetic.001' })).toEqual([]);
    expect(calls[2]?.url).toContain('doi=10.9999%2Fsynthetic.001');
  });
});
