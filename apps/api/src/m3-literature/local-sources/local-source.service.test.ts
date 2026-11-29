// M3-12 : sources locales (REQ-M3-002, REQ-M3-008). Revues et congrès synthétiques.
import { describe, expect, it } from 'vitest';
import { approvedStrategy } from '../test-support/helpers.js';
import { SYNTH_SOURCES, SYNTH_SUBSTANCES, createM3TestBed } from '../test-support/setup.js';

const ref = { module: 'm3' as const, type: 'm3_lit_source', id: SYNTH_SOURCES.localJournal };

describe('M3-12 sources locales', () => {
  it('REQ-M3-002 : planification, revue « rien trouvé » consignée (SearchRecord) et replanifiée', async () => {
    const t = await createM3TestBed('2027-01-04T15:00:00Z');
    await t.daily.daily('2027-01-04');
    const [first] = await t.biz.deadlines.listForEntity(ref);
    expect(first).toMatchObject({
      rule: 'M3_LIT_LOCAL_SOURCE_REVIEW',
      day0: '2027-01-04',
      status: 'open',
    });
    t.clock.set(new Date('2027-01-20T15:00:00Z'));
    const spec = t.as('pv_specialist');
    const r = await t.localSources.review(spec, SYNTH_SOURCES.localJournal, {
      issueLabel: 'vol. 74 n° 1, janvier 2027',
      articlesFound: 0,
    });
    expect(t.searchRecords.get(r.searchRecordId)).toMatchObject({
      resultsCount: 0,
      query: 'Québec Pharmacie — vol. 74 n° 1, janvier 2027',
    });
    const dls = await t.biz.deadlines.listForEntity(ref);
    expect(dls.map((d) => [d.day0, d.status])).toEqual([
      ['2027-01-04', 'met'],
      ['2027-01-20', 'open'],
    ]);
    const [state] = await t.localSources.localSources(spec);
    expect(state?.lastReview?.issueLabel).toBe('vol. 74 n° 1, janvier 2027');
  });

  it('articles saisis, nombre contrôlé ; paramétrage de la source (API Embase refusée)', async () => {
    const t = await createM3TestBed('2027-01-04T15:00:00Z');
    await approvedStrategy(t, SYNTH_SUBSTANCES.oxycodone, { inn: 'oxycodone' });
    const spec = t.as('pv_specialist');
    await expect(
      t.localSources.review(spec, SYNTH_SOURCES.localJournal, {
        issueLabel: 'n° 2',
        articlesFound: 1,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await t.localSources.review(spec, SYNTH_SOURCES.localJournal, {
      issueLabel: 'n° 2',
      articlesFound: 1,
      articles: [{ citation: 'Cas synthétique : oxycodone et chute. Québec Pharm. 2027;74:12.' }],
    });
    expect((await t.screening.queue(spec, { level: 'L1' })).map((q) => q.substanceId)).toEqual([
      SYNTH_SUBSTANCES.oxycodone,
    ]);
    const head = t.as('pv_head');
    await expect(
      t.localSources.configure(head, SYNTH_SOURCES.embase, {
        accessMode: 'api',
        importFormats: [],
        active: true,
      }),
    ).rejects.toMatchObject({ i18nKey: 'm3.errors.embase_api_disabled' });
    const s = await t.localSources.configure(head, SYNTH_SOURCES.localJournal, {
      accessMode: 'manual_review',
      importFormats: [],
      reviewEveryDays: 60,
      active: true,
    });
    expect(s.reviewEveryDays).toBe(60);
    await expect(
      t.localSources.configure(spec, SYNTH_SOURCES.localJournal, {
        accessMode: 'manual_review',
        importFormats: [],
        active: false,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
