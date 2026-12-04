// M3-04 : connecteur PubMed (REQ-M3-020, REQ-M3-005). Aucun appel réseau : `fetch` simulé,
// fichiers fixes synthétiques.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DisabledPubmedConnector, PubmedError } from './connector.js';
import { EutilsPubmedConnector, createPubmedConnector, type EutilsDeps } from './eutils.js';
import { FakePubmedConnector, toPubmedXml } from './fake.js';
import { parsePubmedXml } from './parser.js';

const FIXTURE = fileURLToPath(
  new URL('../../../../tests/fixtures/m3/pubmed/efetch-synthetic.xml', import.meta.url),
);

/** Horloge virtuelle : `sleep` avance le temps sans attendre. */
function virtualDeps(
  respond: (body: URLSearchParams, url: string) => { status: number; body: string },
) {
  let t = 1_000_000;
  const requests: { url: string; body: URLSearchParams; at: number }[] = [];
  const sleeps: number[] = [];
  const deps: EutilsDeps = {
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    fetch: async (url, init) => {
      requests.push({ url, body: init.body, at: t });
      t += 1;
      const r = respond(init.body, url);
      return { status: r.status, text: async () => r.body };
    },
  };
  return { deps, requests, sleeps };
}

const ESEARCH_OK = JSON.stringify({ esearchresult: { count: '1000', webenv: 'W', querykey: '1' } });

describe('M3-04 analyseur XML PubMed (notices synthétiques)', () => {
  const records = parsePubmedXml(readFileSync(FIXTURE, 'utf8'));

  it('accents, entités, résumé structuré, DOI', () => {
    expect(records).toHaveLength(4);
    expect(records[0]).toMatchObject({
      pmid: '99000001',
      doi: '10.9999/synthetic.001',
      title: 'Hépatite après méthylphénidate : cas synthétique chez un adolescent',
      authors: [
        {
          last: 'Tremblay-Synth',
          fore: 'Éloïse',
          affiliation: 'Hôpital fictif, Montréal, Canada.',
        },
        { last: 'Ng', fore: 'K' },
      ],
      pubYear: 2027,
      language: 'fre',
      retracted: false,
    });
    expect(records[0]?.abstract).toContain('transaminases & un ictère');
    expect(records[0]?.abstract).toMatch(/^CONTEXTE: /);
  });

  it('auteur collectif, absence de résumé, MedlineDate', () => {
    expect(records[1]).toMatchObject({
      authors: [{ last: 'SYNTH Opioid Safety Consortium' }],
      pubYear: 2026,
    });
    expect(records[1]?.abstract).toBeUndefined();
    expect(records[1]?.pubDate).toBe('2026 Dec-2027 Jan');
  });

  it('métadonnées bibliographiques : abréviation NLM, volume, numéro, pages (annexe 7 du RSA)', () => {
    expect(records[0]).toMatchObject({
      journal: 'Revue synthétique de pharmacologie',
      journalAbbrev: 'Rev Synth Pharmacol',
      volume: '12',
      issue: '1',
      pages: '101-9',
      pubDate: '2027 Jan',
    });
    // MedlineTA faute d'ISOAbbreviation ; StartPage-EndPage faute de MedlinePgn.
    expect(records[1]).toMatchObject({ journalAbbrev: 'Synth Saf Lett', pages: 'e2001-e2010' });
    expect(records[1]?.volume).toBeUndefined();
    expect(records[2]?.journalAbbrev).toBeUndefined();
  });

  it('publication rétractée, références numériques, résumé de congrès, CDATA, balises internes', () => {
    expect(records[2]).toMatchObject({ retracted: true, abstract: 'Fictitious abstract éè.' });
    expect(records[3]).toMatchObject({
      isConferenceAbstract: true,
      title: 'Methadone QT prolongation: synthetic congress abstract',
      abstract: 'Synthetic <abstract> with CDATA.',
    });
  });

  it('la doublure produit un XML relu à l’identique', () => {
    const xml = toPubmedXml([
      {
        pmid: '99000009',
        title: 'Étude « synthétique » & co',
        authors: [{ last: 'Côté' }],
        edat: '2027-01-02',
        doi: '10.9999/x',
        journalAbbrev: 'Synth J',
        volume: '3',
        issue: '2',
        pages: '10-5',
      },
    ]);
    expect(parsePubmedXml(xml)[0]).toMatchObject({
      pmid: '99000009',
      title: 'Étude « synthétique » & co',
      doi: '10.9999/x',
      journalAbbrev: 'Synth J',
      volume: '3',
      issue: '2',
      pages: '10-5',
    });
  });
});

describe('M3-04 client E-utilities (REQ-M3-020)', () => {
  it('désactivé par défaut : aucune clé, aucun appel', async () => {
    const c = createPubmedConnector({});
    expect(c).toBeInstanceOf(DisabledPubmedConnector);
    expect(c.enabled).toBe(false);
    await expect(c.esearch('x', { from: '2027-01-01', to: '2027-01-07' })).rejects.toBeInstanceOf(
      PubmedError,
    );
    expect(createPubmedConnector({ M3_PUBMED_ENABLED: 'true' })).toBeInstanceOf(
      DisabledPubmedConnector,
    );
  });

  it('500 lots EFetch : au plus 8 requêtes par seconde ; tool, email et api_key dans chaque appel', async () => {
    const v = virtualDeps((body) =>
      body.has('term')
        ? { status: 200, body: ESEARCH_OK }
        : { status: 200, body: '<PubmedArticleSet/>' },
    );
    const c = new EutilsPubmedConnector(
      { tool: 'biovigil', email: 'dev-synth@exemple.test', apiKey: 'SYNTHKEY' },
      v.deps,
    );
    const h = await c.esearch('synthetine[tiab]', { from: '2027-01-01', to: '2027-01-07' });
    for (let i = 0; i < 500; i++) await c.efetch(h, i * 200, 200);
    expect(v.requests).toHaveLength(501);
    for (const r of v.requests) {
      expect(r.body.get('tool')).toBe('biovigil');
      expect(r.body.get('email')).toBe('dev-synth@exemple.test');
      expect(r.body.get('api_key')).toBe('SYNTHKEY');
    }
    for (const r of v.requests) {
      const inWindow = v.requests.filter((x) => x.at >= r.at && x.at < r.at + 1000).length;
      expect(inWindow).toBeLessThanOrEqual(8);
    }
    const first = v.requests[0]!.body;
    expect(Object.fromEntries(first)).toMatchObject({
      usehistory: 'y',
      datetype: 'edat',
      mindate: '2027/01/01',
      maxdate: '2027/01/07',
    });
    expect(v.requests[1]!.body.get('retmax')).toBe('200');
  });

  it('sans clé : au plus 2 requêtes par seconde', async () => {
    const v = virtualDeps(() => ({ status: 200, body: ESEARCH_OK }));
    const c = new EutilsPubmedConnector(
      { tool: 'biovigil', email: 'dev-synth@exemple.test' },
      v.deps,
    );
    for (let i = 0; i < 20; i++) await c.esearch('x', { from: '2027-01-01', to: '2027-01-02' });
    for (const r of v.requests) {
      expect(
        v.requests.filter((x) => x.at >= r.at && x.at < r.at + 1000).length,
      ).toBeLessThanOrEqual(2);
      expect(r.body.has('api_key')).toBe(false);
    }
  });

  it('REQ-M3-005 : 429 puis 5xx repris (30 s, 2 min), échec après 3 reprises', async () => {
    let n = 0;
    const v = virtualDeps(() => {
      n += 1;
      return n === 1
        ? { status: 429, body: '' }
        : n === 2
          ? { status: 503, body: '' }
          : { status: 200, body: ESEARCH_OK };
    });
    const c = new EutilsPubmedConnector(
      { tool: 'biovigil', email: 'dev-synth@exemple.test' },
      v.deps,
    );
    await expect(c.esearch('x', { from: '2027-01-01', to: '2027-01-02' })).resolves.toMatchObject({
      count: 1000,
    });
    expect(v.sleeps.filter((s) => s >= 30_000)).toEqual([30_000, 120_000]);

    const down = virtualDeps(() => ({ status: 500, body: '' }));
    const c2 = new EutilsPubmedConnector(
      { tool: 'biovigil', email: 'dev-synth@exemple.test' },
      down.deps,
    );
    await expect(c2.esearch('x', { from: '2027-01-01', to: '2027-01-02' })).rejects.toMatchObject({
      code: 'pubmed.http_500',
    });
    expect(down.requests).toHaveLength(4);
    const bad = virtualDeps(() => ({ status: 400, body: '' }));
    const c3 = new EutilsPubmedConnector(
      { tool: 'biovigil', email: 'dev-synth@exemple.test' },
      bad.deps,
    );
    await expect(c3.esearch('x', { from: '2027-01-01', to: '2027-01-02' })).rejects.toMatchObject({
      code: 'pubmed.http_400',
      retryable: false,
    });
  });

  it('doublure : filtre par edat, pannes programmées', async () => {
    const f = new FakePubmedConnector();
    f.records = [
      { pmid: '99000101', title: 'A', authors: [{ last: 'X' }], edat: '2027-01-03' },
      { pmid: '99000102', title: 'B', authors: [{ last: 'Y' }], edat: '2027-02-03' },
    ];
    const h = await f.esearch('q', { from: '2027-01-01', to: '2027-01-31' });
    expect(h.count).toBe(1);
    expect(parsePubmedXml(await f.efetch(h, 0, 200)).map((r) => r.pmid)).toEqual(['99000101']);
    f.failures.push(new PubmedError('pubmed.http_503', true));
    await expect(f.esearch('q', { from: '2027-01-01', to: '2027-01-31' })).rejects.toMatchObject({
      code: 'pubmed.http_503',
    });
  });
});
