// M3-03 : stratégies versionnées (REQ-M3-001, REQ-M3-003, REQ-M3-004). Données synthétiques.
import { describe, expect, it } from 'vitest';
import { approvedStrategy, draftStrategy, proofFor } from '../test-support/helpers.js';
import { SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';

const err = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e: { code?: string; i18nKey?: string }) => ({ code: e.code, key: e.i18nKey }),
  );

describe('M3-03 stratégies', () => {
  it('REQ-M3-001 : fréquence > 14 j refusée sans justification, acceptée avec', async () => {
    const t = await createM3TestBed();
    const { id, author } = await draftStrategy(t, SYNTH_SUBSTANCES.oxycodone);
    expect(await err(t.strategies.patch(author, id, { frequencyDays: 21 }))).toMatchObject({
      code: 'VALIDATION',
    });
    await t.strategies.patch(author, id, {
      frequencyDays: 21,
      riskJustification: 'SYNTH risque faible',
    });
    const s = await t.strategies.submit(author, id);
    expect(s.strategy.status).toBe('in_review');
  });

  it('REQ-M3-003 : catégorie de terme obligatoire manquante', async () => {
    const t = await createM3TestBed();
    const { id, author } = await draftStrategy(t, SYNTH_SUBSTANCES.oxycodone);
    await t.strategies.putTerms(author, id, [
      { category: 'inn', value: 'oxycodone' },
      { category: 'indexed_term', value: 'Oxycodone[MeSH]' },
      { category: 'brand_name', value: 'Bio-Oxycodone' },
    ]);
    expect(await err(t.strategies.submit(author, id))).toEqual({
      code: 'VALIDATION',
      key: 'm3.errors.missingTermCategory',
    });
  });

  it('séparation des tâches : l’auteur ne peut pas approuver', async () => {
    const t = await createM3TestBed();
    const author = t.as(['pv_head'], 'auteur-chef');
    const { id } = await draftStrategy(t, SYNTH_SUBSTANCES.oxycodone, { author });
    await t.strategies.submit(author, id);
    const ch = await t.strategies.signChallenge(author, id);
    expect(
      await err(t.strategies.approve(author, id, { esign: proofFor(t, author, ch) })),
    ).toMatchObject({
      code: 'FORBIDDEN',
      key: 'm3.errors.segregation_of_duties',
    });
  });

  it('approbation : document, événement, échéance de revue ; activation et retrait sans écart', async () => {
    const t = await createM3TestBed('2027-01-15T12:00:00Z');
    const v1 = await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, {
      effectiveFrom: '2027-01-01',
    });
    expect(v1.strategy.status).toBe('active');
    expect(t.documents.published.map((d) => d.template)).toContain('TPL-M3-STRATEGY');
    expect(t.core.events.published('literature.strategy.approved')).toHaveLength(1);
    const review = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_lit_strategy',
      id: v1.strategy.id,
    });
    expect(review.map((d) => d.rule)).toContain('M3_LIT_STRATEGY_REVIEW');

    const draft = await t.strategies.create(v1.author, {
      substanceId: SYNTH_SUBSTANCES.oxycodone,
      basedOnVersionId: v1.strategy.id,
    });
    expect(draft.terms).toHaveLength(4);
    expect(draft.strategy.version).toBe(2);
    await t.strategies.patch(v1.author, draft.strategy.id, { effectiveFrom: '2027-02-01' });
    await t.strategies.putTerms(v1.author, draft.strategy.id, [
      ...draft.terms.map((x) => ({ category: x.category, value: x.value })),
      { category: 'metabolite', value: 'oxymorphone' },
    ]);
    const diff = await t.strategies.diff(v1.author, v1.strategy.id, draft.strategy.id);
    expect(diff.changes.map((c) => c.kind)).toEqual(expect.arrayContaining(['changed', 'added']));
    await t.strategies.submit(v1.author, draft.strategy.id);
    const ch = await t.strategies.signChallenge(v1.head, draft.strategy.id);
    await t.strategies.approve(v1.head, draft.strategy.id, { esign: proofFor(t, v1.head, ch) });
    expect((await t.strategies.get(draft.strategy.id)).strategy.status).toBe('approved');
    await t.strategies.activateDue(t.system(), '2027-02-01');
    const [a, b] = await Promise.all([
      t.strategies.get(v1.strategy.id),
      t.strategies.get(draft.strategy.id),
    ]);
    expect(a.strategy).toMatchObject({ status: 'retired', effectiveTo: '2027-01-31' });
    expect(b.strategy).toMatchObject({ status: 'active', effectiveFrom: '2027-02-01' });
  });

  it('revue « sans changement » signée : échéance satisfaite et replanifiée', async () => {
    const t = await createM3TestBed();
    const v1 = await approvedStrategy(t, SYNTH_SUBSTANCES.methadone);
    t.clock.set(new Date('2027-12-01T15:00:00Z'));
    const ch = await t.strategies.signChallenge(v1.head, v1.strategy.id);
    await t.strategies.reviewNoChange(v1.head, v1.strategy.id, {
      rationale: 'SYNTH aucune nouvelle donnée',
      esign: proofFor(t, v1.head, ch),
    });
    const dls = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_lit_strategy',
      id: v1.strategy.id,
    });
    expect(
      dls
        .filter((d) => d.rule === 'M3_LIT_STRATEGY_REVIEW')
        .map((d) => d.status)
        .sort(),
    ).toEqual(['met', 'open']);
  });
});
