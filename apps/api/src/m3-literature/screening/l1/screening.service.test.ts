// M3-08 : tri de niveau 1 (REQ-M3-006, REQ-M3-007, REQ-M3-010). Notices synthétiques.
import { describe, expect, it } from 'vitest';
import { approvedStrategy, at, pubmedOnly, synthRecord } from '../../test-support/helpers.js';
import { SYNTH_SOURCES, SYNTH_SUBSTANCES, createM3TestBed } from '../../test-support/setup.js';

const sub = SYNTH_SUBSTANCES.oxycodone;
const aRef = (id: string) => ({ module: 'm3' as const, type: 'm3_article', id: id as never });

async function bedWithArticles() {
  const t = await createM3TestBed('2027-01-01T15:00:00Z');
  await pubmedOnly(t);
  const s = await approvedStrategy(t, sub, { effectiveFrom: '2027-01-01', inn: 'oxycodone' });
  t.pubmed.records = [
    synthRecord('99000001', '2027-01-03'),
    synthRecord('99000002', '2027-01-04', { abstract: undefined }),
  ];
  at(t, '2027-01-08');
  await t.runs.create(t.as('pv_specialist'), {
    strategyId: s.strategy.id,
    sourceId: SYNTH_SOURCES.pubmed,
  });
  return { t, s };
}

describe('M3-08 tri de niveau 1', () => {
  it('file L1 par âge avec échéance ; décision L1 ; échéance satisfaite', async () => {
    const { t } = await bedWithArticles();
    const spec = t.as('pv_specialist', 'trieur');
    const q = await t.screening.queue(spec, { level: 'L1' });
    expect(q.map((i) => i.title)).toEqual([
      'Synthetic article 99000001',
      'Synthetic article 99000002',
    ]);
    expect(q[0]!.dueAt).not.toBeNull();
    const s = await t.screening.decide(spec, {
      articleId: q[0]!.articleId,
      substanceId: sub,
      level: 'L1',
      l1Decision: 'not_relevant',
      notRelevantReason: 'no_safety_content',
      rationale: 'SYNTH aucune donnée d’innocuité',
    });
    expect(s).toMatchObject({ l1Decision: 'not_relevant', reviewerId: spec.actor.id });
    expect(t.core.events.published('literature.article.screened')).toHaveLength(1);
    const dl = await t.biz.deadlines.listForEntity(aRef(q[0]!.articleId));
    expect(dl.find((d) => d.rule === 'M3_LIT_L1_SCREEN')?.status).toBe('met');
    expect((await t.screening.queue(spec, { level: 'L1' })).map((i) => i.articleId)).toEqual([
      q[1]!.articleId,
    ]);
  });

  it('motif obligatoire pour « non pertinent » ; traitement par lot ; cas potentiel → texte intégral et L2', async () => {
    const { t } = await bedWithArticles();
    const spec = t.as('pv_specialist');
    const q = await t.screening.queue(spec, { level: 'L1' });
    await expect(
      t.screening.decide(spec, {
        articleId: q[0]!.articleId,
        substanceId: sub,
        level: 'L1',
        l1Decision: 'not_relevant',
        rationale: 'x',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await t.screening.decideBatch(
      spec,
      q.map((i) => ({
        articleId: i.articleId,
        substanceId: sub,
        level: 'L1',
        l1Decision: 'potential_icsr',
        rationale: 'SYNTH cas possible',
      })),
    );
    expect(await t.screening.queue(spec, { level: 'L1' })).toEqual([]);
    expect(await t.screening.queue(spec, { level: 'L2' })).toHaveLength(2);
    const rules = (await t.biz.deadlines.listForEntity(aRef(q[0]!.articleId)))
      .map((d) => d.rule)
      .sort();
    expect(rules).toEqual(['M3_LIT_FULLTEXT_REQUEST', 'M3_LIT_L1_SCREEN', 'M3_LIT_L2_REVIEW']);
  });

  it('REQ-M3-006 : notice déjà triée qui réapparaît sans modification → hors file ; modifiée → retour en file', async () => {
    const { t, s } = await bedWithArticles();
    const spec = t.as('pv_specialist');
    for (const i of await t.screening.queue(spec, { level: 'L1' })) {
      await t.screening.decide(spec, {
        articleId: i.articleId,
        substanceId: sub,
        level: 'L1',
        l1Decision: 'relevant_aggregate',
        rationale: 'SYNTH',
      });
    }
    t.pubmed.records = [
      synthRecord('99000001', '2027-01-03'),
      synthRecord('99000002', '2027-01-04', { abstract: 'Résumé ajouté (synthétique).' }),
    ];
    at(t, '2027-01-15');
    await t.runs.create(spec, { strategyId: s.strategy.id, sourceId: SYNTH_SOURCES.pubmed });
    const q = await t.screening.queue(spec, { level: 'L1' });
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({
      title: 'Synthetic article 99000002',
      dedupeStatus: 'updated_prior',
    });
  });

  it('article saisi manuellement (tiers sous contrat) : rattaché par les termes, contact chiffré et masqué', async () => {
    const t = await createM3TestBed('2027-03-04T15:00:00Z');
    await pubmedOnly(t);
    await approvedStrategy(t, sub, { effectiveFrom: '2027-01-01', inn: 'oxycodone' });
    const spec = t.as('pv_specialist');
    const a = await t.articles.createManual(spec, {
      source: 'licensor_feed',
      citation: 'Synthetic oxycodone case report. Synth J. 2027;1:1.',
      receivedByContractorAt: '2027-03-01T14:00:00Z',
      contractorPartnerId: '019ad3b0-0000-7000-8000-000000000001',
      correspondingAuthorContact: 'auteur.synth@exemple.test',
    });
    expect(a.correspondingAuthorContact).not.toContain('exemple');
    const d = await t.articles.detail(spec, a.id);
    expect(d.substanceIds).toEqual([sub]);
    const { articleView } = await import('../../articles/articles.controller.js');
    expect(articleView(a).correspondingAuthorContact).toEqual({ masked: true, kind: 'contact' });
    const dl = (await t.biz.deadlines.listForEntity(aRef(a.id)))[0];
    expect(dl).toMatchObject({ rule: 'M3_LIT_L1_SCREEN', day0: '2027-03-01' });
    expect(await t.articles.list(spec, { q: 'OXYCODONE case' })).toHaveLength(1);
  });
});
