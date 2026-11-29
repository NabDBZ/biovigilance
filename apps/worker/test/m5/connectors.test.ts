// M5-07, M5-10, M5-16, M5-19 : moteur des connecteurs et connecteurs S01, S09, S11 sur des jeux
// figés **synthétiques** ; aucun appel réseau (QO-57). REQ-M5-024, REQ-M5-026, REQ-M5-027.
import { describe, expect, it } from 'vitest';
import {
  DisabledHttpClient,
  DpdApiConnector,
  FixtureHttpClient,
  GazetteConnector,
  RecallsConnector,
  runConnector,
  sha256,
  type ConnectorContext,
  type GuardedHttpClient,
} from '../../src/m5/index.js';
import { RECALLS_FR_URL } from '../../src/m5/connectors/recalls/connector.js';
import type { DpdProduct } from '../../src/m5/connectors/dpd_api/connector.js';
import { parseFrenchDate } from '../../src/m5/connectors/gazette/connector.js';

function ctx(
  http: GuardedHttpClient,
  config: Record<string, unknown> = {},
): ConnectorContext & { raw: string[] } {
  const raw: string[] = [];
  return {
    raw,
    sourceCode: 'S01',
    runId: 'synth-run',
    config,
    http,
    storeRaw: async (name, body) => {
      raw.push(name);
      return { objectKey: `m5/raw/${name}`, sha256: sha256(body) };
    },
    log: { info: () => undefined },
    signal: new AbortController().signal,
  };
}
const noSleep = async () => undefined;
const BASE = 'https://health-products.canada.ca/api/drug';

const DPD = {
  [`${BASE}/activeingredient/?lang=en&type=json&ingredientname=synthetamine`]: JSON.stringify([
    { drug_code: 900001, ingredient_name: 'SYNTHETAMINE', strength: '30', strength_unit: 'MG' },
  ]),
  [`${BASE}/drugproduct/?lang=en&type=json&id=900001`]: JSON.stringify([
    {
      drug_code: 900001,
      drug_identification_number: '99000901',
      brand_name: 'SYNTH-GEN',
      company_name: 'SYNTH PHARMA',
      last_update_date: '2027-01-10',
    },
  ]),
  [`${BASE}/status/?lang=en&type=json&id=900001`]: JSON.stringify([
    { status: 'Marketed', history_date: '2027-01-05' },
  ]),
};

describe('M5-07 Moteur des connecteurs', () => {
  it('source désactivée par défaut : aucune exécution, aucun appel réseau (QO-57)', async () => {
    const http = new FixtureHttpClient(DPD);
    const r = await runConnector(
      new DpdApiConnector(),
      ctx(http, { ingredients: ['synthetamine'] }),
      {
        previous: () => undefined,
        enabled: false,
      },
    );
    expect(r.status).toBe('skipped_disabled');
    expect(http.calls).toEqual([]);
  });

  it('3 essais puis échec sans observation partielle ; client par défaut sans réseau', async () => {
    const waits: number[] = [];
    const r = await runConnector(
      new DpdApiConnector(),
      ctx(new DisabledHttpClient(), { ingredients: ['x'] }),
      {
        previous: () => undefined,
        enabled: true,
        sleep: async (ms) => {
          waits.push(ms);
        },
      },
    );
    expect(r.status).toBe('failed');
    expect(r.attempts).toBe(3);
    expect(r.changes).toEqual([]);
    expect(waits).toEqual([30_000, 120_000]);
    expect(r.error).toContain('désactivé');
  });
});

describe('M5-10 Connecteur dpd_api (S01)', () => {
  it('@REQ-M5-027 nouveau drug_code « Marketed » : observation nouvelle, réponse brute hachée, SearchRecord', async () => {
    const c = ctx(new FixtureHttpClient(DPD), { ingredients: ['synthetamine'] });
    const r = await runConnector(new DpdApiConnector(), c, {
      previous: () => undefined,
      enabled: true,
      sleep: noSleep,
    });
    expect(r.status).toBe('success');
    expect(r.itemsNew).toBe(1);
    const obs = r.changes[0]?.observation.normalized as { status: string; din: string };
    expect(obs).toMatchObject({ status: 'Marketed', din: '99000901' });
    expect(r.rawObjects[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.searchRecord).toMatchObject({
      source: 'bdpp',
      sourceDetail: 'bdpp_api',
      resultsCount: 1,
    });
    expect(r.licenceAttribution).toContain('Licence du gouvernement ouvert');
    // 2e exécution identique : inchangé ; changement de last_update_date : modifié.
    const prev = r.changes[0]?.observation.normalized;
    const again = await runConnector(new DpdApiConnector(), c, {
      previous: () => prev,
      enabled: true,
    });
    expect(again.changes[0]?.change.kind).toBe('unchanged');
    const changed = await runConnector(new DpdApiConnector(), c, {
      previous: () => ({ ...(prev as DpdProduct), lastUpdateDate: '2026-12-01' }),
      enabled: true,
    });
    expect(changed.changes[0]?.change.fields?.map((f) => f.field)).toEqual(['lastUpdateDate']);
  });

  it('changement de format (colonne renommée) : échec, rien de chargé', async () => {
    const broken = {
      ...DPD,
      [`${BASE}/drugproduct/?lang=en&type=json&id=900001`]: JSON.stringify([
        { drug_code: 900001, brand: 'X' },
      ]),
    };
    const r = await runConnector(
      new DpdApiConnector(),
      ctx(new FixtureHttpClient(broken), { ingredients: ['synthetamine'] }),
      {
        previous: () => undefined,
        enabled: true,
        sleep: noSleep,
      },
    );
    expect(r.status).toBe('failed');
    expect(r.changes).toEqual([]);
  });
});

const RECALLS = JSON.stringify([
  {
    NID: 'SYN-1',
    Titre: 'SYNTH Hydromorphone injectable : rappel',
    URL: 'https://exemple.test/r1',
    Organization: 'Médicaments et produits de santé',
    Produit: 'Hydromorphone (synthétique)',
    Problème: 'Contamination',
    Catégorie: 'Médicaments',
    'Classe de rappel': 'Type I',
    'Dernière mise à jour': '2027-02-01',
    Archivé: false,
  },
  {
    NID: 'SYN-2',
    Titre: 'Aliment SYNTH',
    URL: 'https://exemple.test/r2',
    Organization: 'Aliments',
    'Dernière mise à jour': '2027-02-01',
  },
]);

describe('M5-16 Connecteur recalls (S09)', () => {
  it('@REQ-M5-024 filtre « Médicaments et produits de santé », classe de rappel conservée', async () => {
    const r = await runConnector(
      new RecallsConnector(),
      ctx(new FixtureHttpClient({ [RECALLS_FR_URL]: RECALLS })),
      {
        previous: () => undefined,
        enabled: true,
      },
    );
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]?.observation.normalized).toMatchObject({
      nid: 'SYN-1',
      recallClass: 'Type I',
    });
  });

  it('mode dégradé : fichier téléversé, statut « manual »', async () => {
    const r = await runConnector(new RecallsConnector(), ctx(new DisabledHttpClient()), {
      previous: () => undefined,
      enabled: false,
      upload: { file: new TextEncoder().encode(RECALLS), filename: 'SCRSAMDonneesOuvertes.json' },
    });
    expect(r.status).toBe('manual');
    expect(r.trigger).toBe('upload');
    expect(r.changes).toHaveLength(1);
  });

  it('colonne manquante : échec du téléversement', async () => {
    const r = await runConnector(new RecallsConnector(), ctx(new DisabledHttpClient()), {
      previous: () => undefined,
      enabled: false,
      sleep: noSleep,
      upload: {
        file: new TextEncoder().encode(JSON.stringify([{ NID: 'x' }])),
        filename: 'x.json',
      },
    });
    expect(r.status).toBe('failed');
  });
});

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Règlement modifiant le Règlement sur les substances désignées (SYNTH)</title><link>https://exemple.test/p1/a1</link><guid>p1-a1</guid><pubDate>Sat, 06 Feb 2027 00:00:00 GMT</pubDate></item>
<item><title>Avis sans rapport (SYNTH)</title><link>https://exemple.test/p1/a2</link><guid>p1-a2</guid><pubDate>Sat, 06 Feb 2027 00:00:00 GMT</pubDate></item>
</channel></rss>`;
const NOTICE = `<html><body><h1>Projet de règlement</h1><p>Les intéressés peuvent présenter leurs observations dans les 25 jours suivant la date de publication.</p><p>Le règlement entre en vigueur le 1er juin 2027.</p></body></html>`;

describe('M5-19 Connecteur gazette (S11)', () => {
  it('@REQ-M5-026 mots-clés, date limite de commentaires et entrée en vigueur extraites', async () => {
    const http = new FixtureHttpClient({
      'https://exemple.test/rss/p1.xml': RSS,
      'https://exemple.test/p1/a1': NOTICE,
      'https://exemple.test/p1/a2': '<html><body>Autre sujet.</body></html>',
    });
    const r = await runConnector(
      new GazetteConnector(),
      ctx(http, { feeds: [{ url: 'https://exemple.test/rss/p1.xml', part: 'I' }] }),
      { previous: () => undefined, enabled: true },
    );
    expect(r.itemsFetched).toBe(2);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]?.observation.normalized).toMatchObject({
      docKind: 'regulation_proposed',
      publishedAt: '2027-02-06',
      commentDeadline: '2027-03-03',
      effectiveDate: '2027-06-01',
      matchedKeywords: ['substances désignées'],
    });
    expect(parseFrenchDate('15 août 2027')).toBe('2027-08-15');
  });
});
