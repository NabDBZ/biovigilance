// Veille des autorités étrangères (M2-15) : connecteur RSS réel contre un serveur HTTP local,
// filtre par ingrédient, preuve de chaque cycle (SearchRecord, même vide), échec après 3
// tentatives, cycle manqué, revue manuelle avec preuve, paramétrage. Données synthétiques.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { SYNTH, createM2TestBed } from '../test-support/setup.js';
import { seedAuthority } from '../test-support/search-records.js';
import { HttpFeedConnector, matchIngredients, parseFeed, parseJsonFeed } from './connectors.js';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>SYNTH safety alerts</title>
<item><title><![CDATA[SYNTH : Oxycodone &amp; risque respiratoire]]></title>
<link>https://example.org/alerts/1</link><pubDate>Fri, 12 Mar 2027 14:00:00 GMT</pubDate>
<description>Mise à jour de l’étiquette.</description></item>
<item><title>SYNTH : Paracétamol</title><link>https://example.org/alerts/2</link>
<pubDate>Fri, 12 Mar 2027 15:00:00 GMT</pubDate></item>
</channel></rss>`;

let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
  server = undefined;
});

async function feedServer(body: () => { status: number; text: string }) {
  let hits = 0;
  server = createServer((_req, res) => {
    hits += 1;
    const b = body();
    res.statusCode = b.status;
    res.setHeader('content-type', 'application/rss+xml');
    res.end(b.text);
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/feed.xml`, hits: () => hits };
}

describe('M2-15 analyse des flux', () => {
  it('RSS 2.0, Atom 1.0 et JSON Feed', () => {
    expect(parseFeed(RSS)).toEqual([
      expect.objectContaining({
        title: 'SYNTH : Oxycodone & risque respiratoire',
        url: 'https://example.org/alerts/1',
        publishedAt: '2027-03-12T14:00:00.000Z',
      }),
      expect.objectContaining({ title: 'SYNTH : Paracétamol' }),
    ]);
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>SYNTH Tapentadol</title>
      <link href="https://example.org/a"/><updated>2027-03-12T10:00:00Z</updated></entry></feed>`;
    expect(parseFeed(atom)[0]).toMatchObject({ url: 'https://example.org/a' });
    expect(
      parseJsonFeed({
        items: [{ title: 'SYNTH', url: 'https://x.org', date_published: '2027-03-01' }],
      }),
    ).toHaveLength(1);
    expect(() => parseJsonFeed({})).toThrow('json_feed_invalid');
  });

  it('filtre par ingrédient actif (mot entier, sans accents ni casse)', () => {
    const ing = [
      { substanceId: 'a', names: ['Oxycodone'] },
      { substanceId: 'b', names: ['codéine'] },
    ];
    expect(matchIngredients({ title: 'OXYCODONE : alerte' }, ing)).toEqual(['a']);
    expect(matchIngredients({ title: 'Hydroxycodonex' }, ing)).toEqual([]);
    expect(matchIngredients({ title: 'x', summary: 'contient de la CODEINE' }, ing)).toEqual(['b']);
  });
});

describe('M2-15 cycles de veille', () => {
  it('@REQ-M2-022 connecteur RSS réel : éléments retenus, SearchRecord, cycle satisfait', async () => {
    const t = createM2TestBed('2027-03-12T16:00:00Z');
    const feed = await feedServer(() => ({ status: 200, text: RSS }));
    const a = await seedAuthority(t, 'TGA', { method: 'rss', sourceUrls: [feed.url] });
    const r = await t.jobs.run(t.system(), { job: 'foreign_watch_due' });
    expect(r.counts).toMatchObject({ runs: 1, failed: 0 });
    const [run] = await t.store.find('foreignWatchRun', { authorityId: a.id });
    expect(run).toMatchObject({ status: 'ok', itemsScanned: 2, itemsMatched: 1 });
    expect(t.searchRecords.records[0]).toMatchObject({
      source: 'foreign_authority',
      resultsCount: 1,
    });
    const inbox = await t.foreignWatch.inbox(t.as('pv_specialist'), { authority: 'TGA' });
    expect(inbox.items).toEqual([
      expect.objectContaining({ authorityCode: 'TGA', matchedSubstanceIds: [SYNTH.oxycodone] }),
    ]);
    const [cycle] = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_foreign_authority',
      id: a.id as UUID,
    });
    expect(cycle?.rule).toBe('M2_FOREIGN_WATCH_CYCLE');
    expect(Date.parse(cycle!.dueAt)).toBe(Date.parse('2027-03-13T16:00:00Z'));
    // Rejouée aussitôt : cycle non dû, aucune nouvelle exécution.
    expect((await t.jobs.run(t.system(), { job: 'foreign_watch_due' })).counts['runs']).toBe(0);
    await t.foreignWatch.dismissItem(t.as('pv_specialist'), inbox.items[0]!.id as UUID, {
      reason: 'SYNTH : déjà notifié par la FDA (même enjeu).',
    });
    expect((await t.foreignWatch.inbox(t.as('pv_specialist'), {})).items).toHaveLength(0);
  });

  it('@REQ-M2-022 Scénario: Chaque cycle de veille laisse une preuve, même vide', async () => {
    const t = createM2TestBed('2027-03-12T16:00:00Z');
    const feed = await feedServer(() => ({ status: 200, text: '<rss><channel></channel></rss>' }));
    const a = await seedAuthority(t, 'TGA', { method: 'rss', sourceUrls: [feed.url] });
    await t.jobs.run(t.system(), { job: 'foreign_watch_due' });
    const [run] = await t.store.find('foreignWatchRun', { authorityId: a.id });
    expect(run).toMatchObject({ status: 'ok', itemsScanned: 0, itemsMatched: 0 });
    expect(t.searchRecords.records).toHaveLength(1);
    expect(t.searchRecords.records[0]?.resultsCount).toBe(0);
  });

  it('échec après 3 tentatives : exécution « failed », tâche de revue manuelle, cycle non fait', async () => {
    const t = createM2TestBed('2027-03-12T16:00:00Z');
    const feed = await feedServer(() => ({ status: 503, text: 'indisponible' }));
    const a = await seedAuthority(t, 'MHRA', { method: 'rss', sourceUrls: [feed.url] });
    const r = await t.jobs.run(t.system(), { job: 'foreign_watch_due' });
    expect(r.counts).toMatchObject({ runs: 0, failed: 1 });
    expect(feed.hits()).toBe(3);
    const [run] = await t.store.find('foreignWatchRun', { authorityId: a.id });
    expect(run).toMatchObject({ status: 'failed', error: 'http_503' });
    expect(
      (await t.biz.tasks.myQueue(t.as('pv_specialist'), { includeRoleQueues: true })).items.some(
        (x) => x.type === 'm2.foreign_watch.manual_review',
      ),
    ).toBe(true);
  });

  it('autorité en revue manuelle : cycle planifié avec tâche, cycle manqué compté, preuve exigée', async () => {
    const t = createM2TestBed('2027-03-12T16:00:00Z');
    const a = await seedAuthority(t, 'PMDA');
    expect((await t.jobs.run(t.system(), { job: 'foreign_watch_due' })).counts).toMatchObject({
      scheduled: 1,
      missed: 0,
    });
    t.clock.advance(25 * 3_600_000);
    expect((await t.jobs.run(t.system(), { job: 'foreign_watch_due' })).counts['missed']).toBe(1);
    const noProof = await t.foreignWatch
      .recordManualRun(t.as('pv_specialist'), {
        authorityId: a.id,
        windowFrom: '2027-03-12T16:00:00Z',
        windowTo: '2027-03-13T16:00:00Z',
        itemsScanned: 4,
        itemsMatched: 0,
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noProof) && noProof.code).toBe('VALIDATION');
    const run = await t.foreignWatch.recordManualRun(t.as('pv_specialist'), {
      authorityId: a.id,
      windowFrom: '2027-03-12T16:00:00Z',
      windowTo: '2027-03-13T16:00:00Z',
      itemsScanned: 4,
      itemsMatched: 0,
      evidenceAttachmentId: SYNTH.evidence,
    });
    expect(run.status).toBe('manual_done');
    const deadlines = await t.platform.deadlines.listForEntity({
      module: 'm2',
      type: 'm2_foreign_authority',
      id: a.id as UUID,
    });
    // Cycle manqué satisfait en retard (preuve), cycle suivant planifié.
    expect(deadlines.filter((d) => d.metAt)).toHaveLength(1);
    expect(deadlines.filter((d) => d.status === 'open')).toHaveLength(1);
  });

  it('paramétrage : cycle ≤ 72 h, désactivation motivée, admin_system technique seulement', async () => {
    const t = createM2TestBed('2027-03-12T16:00:00Z');
    await seedAuthority(t, 'VMD', { humanDrugs: false });
    const tooLong = await t.foreignWatch
      .putAuthority(t.as('pv_head'), 'VMD', {
        method: 'manual_web_review',
        sourceUrls: [],
        checkEveryHours: 96,
        active: true,
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(tooLong) && tooLong.code).toBe('VALIDATION');
    const admin = await t.foreignWatch
      .putAuthority(t.as('admin_system'), 'VMD', {
        method: 'manual_web_review',
        sourceUrls: [],
        checkEveryHours: 24,
        active: false,
        inactiveJustification: 'SYNTH',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(admin) && admin.code).toBe('FORBIDDEN');
    const off = await t.foreignWatch.putAuthority(t.as('pv_head'), 'VMD', {
      method: 'manual_web_review',
      sourceUrls: [],
      checkEveryHours: 24,
      active: false,
      inactiveJustification: 'SYNTH : aucun produit vétérinaire chez Biomed (à confirmer, QO 6).',
    });
    expect(off).toMatchObject({ active: false });
    const tech = await t.foreignWatch.putAuthority(t.as('admin_system'), 'VMD', {
      method: 'rss',
      sourceUrls: ['https://example.org/feed.xml'],
      checkEveryHours: 12,
      active: false,
      inactiveJustification: 'SYNTH : maintenue inactive.',
    });
    expect(tech.method).toBe('rss');
  });

  it('connecteur HTTP : statut non 2xx en erreur technique', async () => {
    const feed = await feedServer(() => ({ status: 404, text: '' }));
    await expect(new HttpFeedConnector('rss').fetchItems(feed.url)).rejects.toThrow('http_404');
  });
});
