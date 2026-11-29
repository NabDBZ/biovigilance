// M3-09 : tri de niveau 2, issues, jour 0 et attribution (REQ-M3-009 à 012, 014, 015).
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { articleInL2, confirmOutcome } from '../test-support/helpers.js';
import { SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';

describe('M3-09 issues et jour 0', () => {
  it('REQ-M3-010 : jour 0 = récupération de la notice (2027-02-03), confirmé par le PSQ', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub, { retrievedAt: '2027-02-03T07:00:00Z' });
    const [o] = await t.outcomes.propose(spec, article.id, [
      {
        substanceId: sub,
        type: 'valid_case',
        patientIndex: 1,
        patientDescriptor: 'homme, 54 ans',
        summary: 'Somnolence (synthétique)',
      },
    ]);
    expect(o).toMatchObject({
      day0: '2027-02-03',
      day0Basis: 'notice_retrieval',
      presumedOwnProduct: true,
      confirmedAt: null,
    });
    const c = await confirmOutcome(t, o!.id);
    expect(c.confirmedAt).not.toBeNull();
    expect(t.core.events.published('literature.case.identified')[0]?.payload).toMatchObject({
      day0: '2027-02-03',
      day0Basis: 'notice_retrieval',
    });
    expect(t.documents.published.some((d) => d.template === 'TPL-M3-L2-FORM')).toBe(true);
    const dl = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_article_outcome',
      id: o!.id,
    });
    expect(dl.map((d) => d.rule)).toEqual(['M3_LIT_CASE_HANDOFF']);
  });

  it('REQ-M3-010 : jour 0 = réception du texte intégral si les critères n’y apparaissent', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub, { l1: 'needs_full_text' });
    t.clock.set(new Date('2027-01-12T20:00:00Z'));
    await t.copies.create(spec, article.id, {
      acquisitionChannel: 'pay_per_view',
      requestedAt: '2027-01-08T15:00:00Z',
      receivedAt: '2027-01-12T15:00:00Z',
      fileId: (
        await t.core.storage.put(t.core.ctx, {
          bytes: new Uint8Array([1]),
          mime: 'application/pdf',
          filename: 'x.pdf',
        })
      ).fileId,
      cost: '30.00',
      currency: 'CAD',
    });
    const [o] = await t.outcomes.propose(spec, article.id, [
      { substanceId: sub, type: 'valid_case', patientIndex: 1 },
    ]);
    expect(o).toMatchObject({ day0: '2027-01-12', day0Basis: 'full_text_receipt' });
  });

  it('REQ-M3-009 : un cas par patient identifiable ; critère manquant obligatoire ; 4 critères exigés', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.tapentadol;
    const { article, spec } = await articleInL2(t, sub, { patients: 3 });
    const out = await t.outcomes.propose(
      spec,
      article.id,
      [1, 2, 3].map((patientIndex) => ({ substanceId: sub, type: 'valid_case', patientIndex })),
    );
    expect(out.map((o) => o.patientIndex)).toEqual([1, 2, 3]);
    await expect(
      t.outcomes.propose(spec, article.id, [
        { substanceId: sub, type: 'valid_case', patientIndex: 2 },
      ]),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      t.outcomes.propose(spec, article.id, [
        { substanceId: sub, type: 'valid_case', patientIndex: 4 },
      ]),
    ).rejects.toMatchObject({ i18nKey: 'm3.errors.minimum_criteria_not_met' });
    await expect(
      t.outcomes.propose(spec, article.id, [{ substanceId: sub, type: 'invalid_case' }]),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    for (const o of out) await confirmOutcome(t, o.id);
    expect(t.core.events.published('literature.case.identified')).toHaveLength(3);
  });

  it('REQ-M3-011, REQ-M3-012 : assistant d’attribution (pays de commercialisation, présomption, autre titulaire)', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.methylphenidate;
    const { article, spec } = await articleInL2(t, sub);
    const germany = await t.outcomes.assist(spec, {
      sameActiveIngredient: true,
      authorSuspectsProduct: true,
      citedBrand: 'none',
      eventCountryMarketedByBiomed: false,
    });
    expect(germany.outcome).toEqual({
      type: 'excluded_not_own_product',
      exclusionCriterion: 'country_of_marketing',
      presumedOwnProduct: false,
    });
    const canada = await t.outcomes.assist(spec, {
      sameActiveIngredient: true,
      authorSuspectsProduct: true,
      citedBrand: 'none',
      eventCountryMarketedByBiomed: true,
      dosageFormMarketedByBiomed: true,
      exposureBeforeFirstSale: false,
    });
    expect(canada.outcome).toEqual({ type: 'valid_case', presumedOwnProduct: true });
    expect(canada.proposal.brandNotIdentified).toBe(true);
    const other = await t.outcomes.assist(spec, {
      sameActiveIngredient: true,
      authorSuspectsProduct: false,
    });
    expect(other.outcome.type).toBe('other_mah_product_suspected');
    const [ex] = await t.outcomes.propose(spec, article.id, [
      {
        substanceId: sub,
        type: 'excluded_not_own_product',
        exclusionCriterion: 'country_of_marketing',
      },
    ]);
    await confirmOutcome(t, ex!.id);
    expect(t.core.events.published('literature.case.identified')).toHaveLength(0);
  });

  it('REQ-M3-014, REQ-M3-015 : étude sur données secondaires et signal → événements vers M2, sans cas', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.lisdexamfetamine;
    const { article, spec } = await articleInL2(t, sub, { patients: 0 });
    const [sec, sig] = await t.outcomes.propose(spec, article.id, [
      {
        substanceId: sub,
        type: 'secondary_data_study',
        summary: 'Cohorte administrative synthétique',
      },
      {
        substanceId: sub,
        type: 'signal_candidate',
        summary: 'Nouvelle association possible (synthétique)',
        meddraPtCode: 10019211,
      },
    ]);
    await confirmOutcome(t, sec!.id);
    await confirmOutcome(t, sig!.id);
    expect(t.core.events.published('literature.asr_finding.recorded')[0]?.payload).toMatchObject({
      type: 'secondary_data_study',
    });
    const raised = t.core.events.published('literature.signal_candidate.raised')[0]?.payload as {
      citation: string;
    };
    expect(raised.citation).toContain('PMID: 99000301');
    expect(t.m1.calls).toHaveLength(0);
  });

  it('REQ-M3-006 : cas déjà présent dans M1 → lien proposé au lieu d’un nouveau cas', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const caseId = '019ad3d0-0000-7000-8000-000000000001' as UUID;
    t.m1.existing.push({
      doi: '10.9999/synthetic.001',
      caseId,
      caseNumber: 'BIO-ICSR-2027-000009',
      literaturePatientIndex: '1',
    });
    const { article, spec } = await articleInL2(t, sub, {
      record: { doi: '10.9999/synthetic.001' },
    });
    const [o] = await t.outcomes.propose(spec, article.id, [
      { substanceId: sub, type: 'valid_case', patientIndex: 1 },
    ]);
    expect(o).toMatchObject({ handoffStatus: 'linked_existing', m1CaseId: caseId });
  });

  it('jour 0 modifié : motif obligatoire, PSQ seulement, audité', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub);
    const [o] = await t.outcomes.propose(spec, article.id, [
      { substanceId: sub, type: 'valid_case', patientIndex: 1 },
    ]);
    await expect(confirmOutcome(t, o!.id, { day0Override: '2027-01-07' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    const c = await confirmOutcome(t, o!.id, {
      day0Override: '2027-01-07',
      reason: 'SYNTH notice reçue la veille par courriel',
    });
    expect(c).toMatchObject({
      day0: '2027-01-07',
      day0OverrideReason: 'SYNTH notice reçue la veille par courriel',
    });
    await expect(t.outcomes.signChallenge(spec, o!.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
