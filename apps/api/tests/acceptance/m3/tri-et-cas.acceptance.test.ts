// Tests d'acceptation M3 (spec §13) — dédoublonnage, jour 0 et validité des cas (lot M3-16).
// Titres identiques à `tri-et-cas.feature`. Données 100 % synthétiques ; M1 simulé.
import type { UUID } from '@biovigil/contracts';
import { addDays } from '@biovigil/contracts/m3';
import { describe, expect, it } from 'vitest';
import {
  SYNTH_SOURCES,
  SYNTH_SUBSTANCES,
  approvedStrategy,
  articleInL2,
  at,
  confirmOutcome,
  createM3TestBed,
  errorOf,
  pubmedOnly,
  synthRecord,
} from './support.js';

describe('Fonctionnalité: Dédoublonnage', () => {
  it('@REQ-M3-006 Scénario: Même PMID dans deux exécutions', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, {
      effectiveFrom: '2027-01-01',
    });
    t.pubmed.records = [synthRecord('99000001', '2027-01-03')];
    at(t, '2027-01-08');
    await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    const [article] = await t.store.list('articles', { pmid: '99000001' });
    await t.screening.decide(t.as('pv_specialist'), {
      articleId: article!.id,
      substanceId: SYNTH_SUBSTANCES.oxycodone,
      level: 'L1',
      l1Decision: 'not_relevant',
      notRelevantReason: 'no_safety_content',
      rationale: 'SYNTH',
    });
    at(t, '2027-01-15');
    const run2 = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    const [hit] = await t.store.list('hits', { runId: run2.id });
    expect(hit?.dedupeStatus).toBe('duplicate_prior');
    expect(await t.screening.queue(t.as('pv_specialist'), { level: 'L1' })).toEqual([]);
  });

  it('@REQ-M3-006 Scénario: Cas déjà présent dans M1', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const caseId = '019ad410-0000-7000-8000-000000000001' as UUID;
    t.m1.existing.push({
      doi: '10.9999/synthetic.001',
      caseId,
      caseNumber: 'BIO-ICSR-2027-000001',
      literaturePatientIndex: '1',
    });
    const { article, spec } = await articleInL2(t, SYNTH_SUBSTANCES.oxycodone, {
      record: { doi: '10.9999/synthetic.001' },
    });
    const [o] = await t.outcomes.propose(spec, article.id, [
      { substanceId: SYNTH_SUBSTANCES.oxycodone, type: 'valid_case', patientIndex: 1 },
    ]);
    expect(o).toMatchObject({ handoffStatus: 'linked_existing', m1CaseId: caseId });
    await confirmOutcome(t, o!.id);
    expect(t.m1.calls).toHaveLength(0);
  });
});

describe('Fonctionnalité: Jour 0 et validité des cas', () => {
  it('@REQ-M3-010 Scénario: Jour 0 à la récupération de la notice', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub, { retrievedAt: '2027-02-03T07:00:00Z' });
    const [o] = await t.outcomes.propose(spec, article.id, [
      { substanceId: sub, type: 'valid_case', patientIndex: 1 },
    ]);
    const c = await confirmOutcome(t, o!.id);
    expect(c).toMatchObject({ day0: '2027-02-03', day0Basis: 'notice_retrieval' });
    expect(t.m1.calls[0]?.day0).toBe('2027-02-03');
    // M1 planifie sa règle de 15 jours civils (M1_HC_SERIOUS_DOMESTIC_ADR_15D) : 2027-02-18.
    expect(addDays(t.m1.calls[0]!.day0, 15)).toBe('2027-02-18');
  });

  it('@REQ-M3-010 @REQ-M3-017 Scénario: Jour 0 à la réception par un tiers', async () => {
    const t = await createM3TestBed('2027-03-04T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    await pubmedOnly(t);
    await approvedStrategy(t, sub, { effectiveFrom: '2027-01-01', inn: 'oxycodone' });
    const spec = t.as('pv_specialist');
    const a = await t.articles.createManual(spec, {
      source: 'licensor_feed',
      citation: 'Synthetic oxycodone case. Synth J. 2027;2:3.',
      receivedByContractorAt: '2027-03-01T15:00:00Z',
      contractorPartnerId: '019ad410-0000-7000-8000-000000000002',
    });
    await t.screening.decide(spec, {
      articleId: a.id,
      substanceId: sub,
      level: 'L1',
      l1Decision: 'potential_icsr',
      rationale: 'SYNTH',
    });
    await t.screening.decide(spec, {
      articleId: a.id,
      substanceId: sub,
      level: 'L2',
      rationale: 'SYNTH',
      criteriaChecklist: [
        { patientIndex: 1, reporter: true, patient: true, product: true, reaction: true },
      ],
    });
    const [o] = await t.outcomes.propose(spec, a.id, [
      { substanceId: sub, type: 'valid_case', patientIndex: 1 },
    ]);
    expect(o).toMatchObject({ day0: '2027-03-01', day0Basis: 'contractor_receipt' });
  });

  it('@REQ-M3-009 Scénario: Un cas par patient identifiable', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.tapentadol;
    const { article, spec } = await articleInL2(t, sub, { patients: 3 });
    const out = await t.outcomes.propose(
      spec,
      article.id,
      [1, 2, 3].map((patientIndex) => ({ substanceId: sub, type: 'valid_case', patientIndex })),
    );
    for (const o of out) await confirmOutcome(t, o.id);
    expect(t.m1.calls.map((c) => c.patientIndex)).toEqual(['1', '2', '3']);
  });

  it('@REQ-M3-009 Scénario: Critère manquant', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const { article, spec } = await articleInL2(t, SYNTH_SUBSTANCES.oxycodone, { patients: 0 });
    expect(
      (
        await errorOf(
          t.outcomes.propose(spec, article.id, [
            { substanceId: SYNTH_SUBSTANCES.oxycodone, type: 'invalid_case' },
          ]),
        )
      ).code,
    ).toBe('VALIDATION');
  });

  it('@REQ-M3-011 Scénario: Cas étranger, marque non identifiée, hors du pays de commercialisation', async () => {
    const t = await createM3TestBed();
    const r = await t.outcomes.assist(t.as('pv_specialist'), {
      sameActiveIngredient: true,
      authorSuspectsProduct: true,
      citedBrand: 'none',
      eventCountryMarketedByBiomed: false,
    });
    expect(r.outcome).toMatchObject({
      type: 'excluded_not_own_product',
      exclusionCriterion: 'country_of_marketing',
    });
  });

  it('@REQ-M3-011 @REQ-M3-012 Scénario: Cas canadien, marque non identifiée', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.methadone;
    const { article, spec } = await articleInL2(t, sub);
    const attribution = {
      sameActiveIngredient: true,
      authorSuspectsProduct: true,
      citedBrand: 'none' as const,
      eventCountryMarketedByBiomed: true,
      dosageFormMarketedByBiomed: true,
      exposureBeforeFirstSale: false,
    };
    expect((await t.outcomes.assist(spec, attribution)).outcome).toEqual({
      type: 'valid_case',
      presumedOwnProduct: true,
    });
    const [o] = await t.outcomes.propose(
      spec,
      article.id,
      [{ substanceId: sub, type: 'valid_case', patientIndex: 1 }],
      { attribution: [attribution] },
    );
    await confirmOutcome(t, o!.id);
    expect(t.m1.calls[0]).toMatchObject({ presumedOwnProduct: true });
    expect(t.m1.calls[0]?.literatureReference.citation).toContain('marque non identifiée');
  });

  it("@REQ-M3-012 Scénario: Produit d'un autre titulaire suspecté par l'auteur", async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub);
    const r = await t.outcomes.assist(spec, {
      sameActiveIngredient: true,
      authorSuspectsProduct: false,
    });
    expect(r.outcome.type).toBe('other_mah_product_suspected');
    const [o] = await t.outcomes.propose(spec, article.id, [
      { substanceId: sub, type: r.outcome.type },
    ]);
    await confirmOutcome(t, o!.id);
    expect(t.m1.calls).toHaveLength(0);
  });

  it('@REQ-M3-014 @REQ-M3-015 Scénario: Étude sur données secondaires', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub, { patients: 0 });
    const [o] = await t.outcomes.propose(spec, article.id, [
      {
        substanceId: sub,
        type: 'secondary_data_study',
        summary: 'Cohorte administrative synthétique',
      },
    ]);
    await confirmOutcome(t, o!.id);
    expect(t.m1.calls).toHaveLength(0);
    expect(t.core.events.published('literature.asr_finding.recorded')).toHaveLength(1);
  });

  it('@REQ-M3-015 Scénario: Signal potentiel transmis à M2', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.lisdexamfetamine;
    const { article, spec } = await articleInL2(t, sub, { patients: 0 });
    const [o] = await t.outcomes.propose(spec, article.id, [
      {
        substanceId: sub,
        type: 'signal_candidate',
        summary: 'Nouvelle association (série synthétique)',
      },
    ]);
    await confirmOutcome(t, o!.id);
    const evt = t.core.events.published('literature.signal_candidate.raised')[0]?.payload as {
      citation: string;
    };
    expect(evt.citation).toContain('Synthetic article 99000301');
  });

  it('@REQ-M3-007 @REQ-M3-018 Scénario: Situation particulière et traduction transmises', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const sub = SYNTH_SUBSTANCES.oxycodone;
    const { article, spec } = await articleInL2(t, sub, {
      record: { title: 'Synthetische Überdosis in der Schwangerschaft', language: 'ger' },
    });
    t.clock.set(new Date('2027-01-09T15:00:00Z'));
    const put = async () =>
      (
        await t.core.storage.put(t.core.ctx, {
          bytes: new Uint8Array([37, 80, 68, 70]),
          mime: 'application/pdf',
          filename: 'synth.pdf',
        })
      ).fileId;
    await t.copies.create(spec, article.id, {
      fileId: await put(),
      acquisitionChannel: 'subscription',
      receivedAt: '2027-01-09T14:00:00Z',
      translationFileId: await put(),
    });
    const [o] = await t.outcomes.propose(spec, article.id, [
      {
        substanceId: sub,
        type: 'valid_case',
        patientIndex: 1,
        summary: 'Surdose pendant la grossesse (traduction synthétique)',
      },
    ]);
    await confirmOutcome(t, o!.id);
    expect(t.m1.calls[0]?.translationAttachmentId).toBeDefined();
    expect(t.m1.calls[0]?.articleCopyAttachmentId).toBeDefined();
  });
});
