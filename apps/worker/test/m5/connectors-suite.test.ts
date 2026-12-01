// Connecteurs des lots M5-11 à M5-15, M5-17, M5-18 et M5-20 à M5-25 sur des jeux figés
// **synthétiques** (aucune donnée réelle, aucun appel réseau ; QO-57). REQ-M5-004, REQ-M5-022,
// REQ-M5-024, REQ-M5-025, REQ-M5-026, REQ-M5-027, REQ-M5-028.
import { describe, expect, it } from 'vitest';
import {
  CV_EXTRACT_URL,
  CvExtractConnector,
  DPD_EXTRACT_URL,
  DisabledHttpClient,
  DpdExtractConnector,
  FixtureHttpClient,
  GSUR_PAGE_URL,
  GsurConnector,
  HcAnnouncementsConnector,
  HtmlWatchConnector,
  JusticeXmlConnector,
  NOC_API_BASE,
  NOC_EXTRACT_URL,
  NocConnector,
  PATENT_ZIP_URL,
  PatentConnector,
  RDI_COLUMNS,
  RDI_PDF_URL,
  RdiConnector,
  ShortagesConnector,
  connectorFor,
  connectorKeys,
  htmlWatchDefaults,
  M5_SOURCE_CATALOG,
  parseAmount,
  parseInesss,
  parseRamq,
  readXlsxRows,
  readZip,
  reconcileDpd,
  runConnector,
  sha256,
  textDate,
  writeXlsx,
  writeZip,
  type ConnectorContext,
  type DpdProduct,
  type GuardedHttpClient,
} from './support.js';

function ctx(
  sourceCode: string,
  http: GuardedHttpClient,
  config: Record<string, unknown> = {},
  secrets: Record<string, string> = {},
): ConnectorContext {
  return {
    sourceCode: sourceCode as `S${string}`,
    runId: 'synth-run',
    config,
    http,
    storeRaw: async (name, body) => ({ objectKey: `m5/raw/${name}`, sha256: sha256(body) }),
    log: { info: () => undefined },
    signal: new AbortController().signal,
    secret: (n) => secrets[n],
  };
}
const opts = { previous: () => undefined, enabled: true, sleep: async () => undefined };

describe('Catalogue et formats', () => {
  it('18 sources, toutes désactivées par défaut ; un connecteur par clé (QO-57)', () => {
    expect(M5_SOURCE_CATALOG).toHaveLength(18);
    expect(M5_SOURCE_CATALOG.every((s) => s.enabled === false)).toBe(true);
    for (const s of M5_SOURCE_CATALOG) expect(connectorFor(s.connectorKey)).toBeDefined();
    expect(connectorKeys()).toHaveLength(13);
  });

  it('ZIP, XLSX, montants et dates', () => {
    const z = readZip(writeZip({ 'a.txt': 'é1', 'b/c.txt': 'x' }));
    expect(new TextDecoder().decode(z.get('a.txt'))).toBe('é1');
    expect(
      readXlsxRows(
        writeXlsx([
          ['A', 'B'],
          ['1', '2'],
        ]),
      ),
    ).toEqual([
      ['A', 'B'],
      ['1', '2'],
    ]);
    expect(parseAmount('1 049,00 $')).toBe('1049.00');
    expect(parseAmount('$1,049')).toBe('1049.00');
    expect(textDate('Effective April 1, 2027')).toBe('2027-04-01');
    expect(textDate('à compter du 1er avril 2027')).toBe('2027-04-01');
  });
});

// ───── S02 ─────
const drug = (code: number, din: string) =>
  `"${code}","Human","Human","${din}","SYNTH-${code}","","N","","1","2027-01-10",""`;
function dpdZip(n: number) {
  const codes = Array.from({ length: n }, (_, i) => 900000 + i);
  return writeZip({
    'drug.txt': codes
      .map((c) => drug(c, String(99000000 + c - 900000).padStart(8, '0')))
      .join('\n'),
    'status.txt': codes.map((c) => `"${c}","Y","Marketed","2027-01-05"`).join('\n'),
    'ingred.txt': codes
      .map((c) => `"${c}","1","SYNTHETAMINE","","30","MG"`)
      .concat(['"1","2","AUTRE","","1","MG"'])
      .join('\n'),
    'comp.txt': codes.map((c) => `"${c}","1","1","SYNTH PHARMA"`).join('\n'),
  });
}

describe('M5-11 dpd_extract (S02) et réconciliation', () => {
  it('@REQ-M5-027 extrait chargé pour la liste de veille ; réconciliation ≥ 99 % sur jeu figé', async () => {
    const r = await runConnector(
      new DpdExtractConnector(),
      ctx('S02', new FixtureHttpClient({ [DPD_EXTRACT_URL]: dpdZip(100) }), {
        ingredients: ['synthetamine'],
      }),
      opts,
    );
    expect(r.status).toBe('success');
    expect(r.changes).toHaveLength(100);
    const extract = r.changes.map((c) => c.observation.normalized as DpdProduct);
    const api = extract.map((p, i) => (i === 0 ? { ...p, status: 'Dormant' } : p));
    const rec = reconcileDpd(api, extract);
    expect(rec.matchedPct).toBe(99);
    expect(rec.ok).toBe(true);
    expect(rec.gaps).toEqual([
      { drugCode: 900000, field: 'status', api: 'Dormant', extract: 'Marketed' },
    ]);
    expect(reconcileDpd(api.slice(0, 90), extract).ok).toBe(false);
  });

  it('HEAD : ETag inchangé, rien à charger', async () => {
    const http = new FixtureHttpClient({
      [`HEAD ${DPD_EXTRACT_URL}`]: { status: 200, body: '', headers: { etag: '"e1"' } },
    });
    const r = await runConnector(
      new DpdExtractConnector(),
      ctx('S02', http, { lastEtag: '"e1"' }),
      opts,
    );
    expect(r.status).toBe('skipped_unchanged');
  });

  it('fichier absent de l’archive : échec, rien de chargé', async () => {
    const r = await runConnector(
      new DpdExtractConnector(),
      ctx('S02', new FixtureHttpClient({ [DPD_EXTRACT_URL]: writeZip({ 'drug.txt': '' }) })),
      opts,
    );
    expect(r.status).toBe('failed');
    expect(r.changes).toEqual([]);
  });
});

describe('M5-12 noc (S03 + S04)', () => {
  it('@REQ-M5-027 nouvel AC détecté sur un ingrédient suivi ; détail par l’API', async () => {
    const http = new FixtureHttpClient({
      [NOC_EXTRACT_URL]: writeZip({
        'noc_main.txt':
          '"300001","2027-02-01","ANDS","","N","","Generic","SYNTH GEN INC"\n"300002","2027-02-02","NDS","","N","","Brand","AUTRE"',
        'noc_din_product.txt': '"300001","99000911"',
        'noc_product_ingredient.txt': '"300001","SYNTHETAMINE"\n"300002","AUTRE"',
      }),
      [`${NOC_API_BASE}/noticeofcompliancemain/?lang=en&type=json&id=300001`]: JSON.stringify([
        { noc_manufacturer_name: 'SYNTH GEN INC', noc_submission_class: 'ANDS' },
      ]),
    });
    const r = await runConnector(
      new NocConnector(),
      ctx('S04', http, { ingredients: ['synthetamine'] }),
      opts,
    );
    expect(r.status).toBe('success');
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]?.observation).toMatchObject({
      table: 'nocRecords',
      normalized: { nocNumber: 300001, dins: ['99000911'], submissionClass: 'ANDS' },
    });
  });
});

// ───── S05 ─────
const GSUR_HEAD = [
  'Medicinal ingredient(s)',
  'Company name',
  'Therapeutic area',
  'Year and month accepted into review',
];
function gsurFixtures(ym: string, rows: string[][]) {
  return {
    [GSUR_PAGE_URL]: `<main><a href="/content/dam/generic-submissions-under-review-${ym}.xlsx">XLSX</a></main>`,
    [`https://www.canada.ca/content/dam/generic-submissions-under-review-${ym}.xlsx`]: writeXlsx([
      ['Liste SYNTH'],
      GSUR_HEAD,
      ...rows,
    ]),
  };
}

describe('M5-13 gsur (S05)', () => {
  it('@REQ-M5-027 ajouts et disparitions (liste complète)', async () => {
    const a = ['Semaglutide SYNTH', 'SYNTH Pharmacare Inc.', 'A10', '2026-09'];
    const b = ['Synthetamine', 'Not available', 'N06', '2026-08'];
    const c = new GsurConnector();
    const r1 = await runConnector(
      c,
      ctx('S05', new FixtureHttpClient(gsurFixtures('2026-09', [a, b]))),
      opts,
    );
    expect(r1.itemsNew).toBe(2);
    const n = r1.changes.map(
      (x) =>
        x.observation.normalized as {
          rowHash: string;
          listAsOf: string;
          companyName: string | null;
        },
    );
    expect(n[0]?.listAsOf).toBe('2026-09-30');
    expect(n[1]?.companyName).toBeNull();
    const state = Object.fromEntries(
      r1.changes.map((x) => [x.observation.key, x.observation.normalized]),
    );
    const r2 = await runConnector(
      c,
      ctx('S05', new FixtureHttpClient(gsurFixtures('2026-10', [b]))),
      {
        ...opts,
        previous: (k) => state[k],
        previousKeys: () => Object.keys(state),
      },
    );
    const kinds = r2.changes.map((x) => x.change.kind).sort();
    expect(kinds).toEqual(['removed', 'unchanged']);
  });

  it('colonne renommée : échec sans chargement', async () => {
    const fx = gsurFixtures('2026-09', [['x']]);
    fx[`https://www.canada.ca/content/dam/generic-submissions-under-review-2026-09.xlsx`] =
      writeXlsx([['Ingredient', 'Company']]);
    const r = await runConnector(new GsurConnector(), ctx('S05', new FixtureHttpClient(fx)), opts);
    expect(r.status).toBe('failed');
  });
});

describe('M5-14 patent (S06)', () => {
  it('@REQ-M5-022 chargement des 3 tables, jointure par Drug_ID', async () => {
    const http = new FixtureHttpClient({
      [PATENT_ZIP_URL]: writeZip({
        'Drugs.txt':
          'Drug_ID,Medicinal_Ingredient,Brand_Name,DIN\n10,SYNTHETAMINE,SYNTH-BRAND,99000001',
        'Patent_Service.txt':
          'Drug_ID,Form_ID,Patent_Number,Filing_Date,Grant_Date,Expiry_Date,First_Person\n10,F1,9999999,2015-01-01,2018-01-01,2035-01-01,SYNTH CO',
        'Submission_Certif.txt': 'Drug_ID\n10\n10',
      }),
    });
    const r = await runConnector(new PatentConnector(), ctx('S06', http), opts);
    expect(r.status).toBe('success');
    expect(r.changes[0]?.observation.normalized).toMatchObject({
      drugId: '10',
      patentNumber: '9999999',
      ingredient: 'SYNTHETAMINE',
      expiryDate: '2035-01-01',
      raw: { certifications: 2 },
    });
  });
});

describe('M5-15 rdi (S07)', () => {
  const rows = [
    [...RDI_COLUMNS],
    [
      'SYNTHETAMINE',
      '000001',
      'SYNTH-INNO',
      'SYNTH CO',
      '2022-01-01',
      '2028-01-01',
      'No',
      '2030-01-01',
    ],
  ];
  it('@REQ-M5-022 sans extracteur PDF : échec, puis mode manuel (CSV)', async () => {
    const http = new FixtureHttpClient({ [RDI_PDF_URL]: '%PDF-1.7 SYNTH' });
    const r = await runConnector(new RdiConnector(), ctx('S07', http), opts);
    expect(r.status).toBe('failed');
    expect(r.error).toContain('mode manuel');
    const csv = `Updated: 2026-11-19\n${rows.map((x) => x.join(',')).join('\n')}`;
    const m = await runConnector(new RdiConnector(), ctx('S07', new DisabledHttpClient()), {
      ...opts,
      upload: { file: new TextEncoder().encode(csv), filename: 'registre.csv' },
    });
    expect(m.status).toBe('manual');
    expect(m.changes[0]?.observation.normalized).toMatchObject({
      protectionEndDate: '2030-01-01',
      registerUpdatedAt: '2026-11-19',
    });
  });

  it('contrôle du nombre de lignes et de la date « Updated »', async () => {
    const http = new FixtureHttpClient({ [RDI_PDF_URL]: '%PDF' });
    const ok = await runConnector(
      new RdiConnector({ extract: async () => ({ updated: '2026-11-19', rows }) }),
      ctx('S07', http),
      opts,
    );
    expect(ok.status).toBe('success');
    const few = await runConnector(
      new RdiConnector({ extract: async () => ({ updated: '2026-11-19', rows }) }),
      ctx('S07', http, { minRows: 50 }),
      opts,
    );
    expect(few.status).toBe('failed');
    const noDate = await runConnector(
      new RdiConnector({ extract: async () => ({ updated: null, rows }) }),
      ctx('S07', http),
      opts,
    );
    expect(noDate.error).toContain('Updated');
  });
});

describe('M5-17 shortages (S10)', () => {
  const base = 'https://api.exemple.test/v9';
  const report = {
    id: 'R1',
    din: '99000901',
    status: 'active_confirmed',
    en_drug_brand_name: 'SYNTH-GEN',
  };
  it('@REQ-M5-023 jeton renouvelé sur 401 ; URL de base configurable ; compte de service', async () => {
    let n = 0;
    const http = new FixtureHttpClient({
      [`POST ${base}/login`]: { status: 200, body: '{}', headers: { 'auth-token': 't' } },
      [`${base}/search?din=99000901`]: () =>
        n++ === 0 ? { status: 401, body: '' } : JSON.stringify({ data: [report] }),
      [`${base}/shortages/R1`]: JSON.stringify({ ...report, updated_date: '2027-02-01' }),
    });
    const r = await runConnector(
      new ShortagesConnector(),
      ctx(
        'S10',
        http,
        { baseUrl: base, dins: ['99000901'] },
        { M5_S10_USERNAME: 'svc', M5_S10_PASSWORD: 'synth' },
      ),
      opts,
    );
    expect(r.status).toBe('success');
    expect(http.calls.filter((c) => c.startsWith('POST'))).toHaveLength(2);
    expect(r.changes[0]?.observation.normalized).toMatchObject({
      reportId: 'R1',
      kind: 'shortage',
      updatedAt: '2027-02-01',
    });
  });

  it('429 : échec après 3 essais (recul du moteur) ; sans compte : aucun appel', async () => {
    const http = new FixtureHttpClient({
      [`POST ${base}/login`]: { status: 200, body: '{"token":"t"}' },
      [`${base}/search?din=99000901`]: { status: 429, body: '' },
    });
    const waits: number[] = [];
    const r = await runConnector(
      new ShortagesConnector(),
      ctx(
        'S10',
        http,
        { baseUrl: base, dins: ['99000901'] },
        { M5_S10_USERNAME: 'svc', M5_S10_PASSWORD: 'synth' },
      ),
      { ...opts, sleep: async (ms) => void waits.push(ms) },
    );
    expect(r.status).toBe('failed');
    expect(r.error).toContain('429');
    expect(waits).toEqual([30_000, 120_000]);
    const none = await runConnector(
      new ShortagesConnector(),
      ctx('S10', http, { baseUrl: base, dins: ['1'] }),
      opts,
    );
    expect(none.error).toContain('compte de service');
  });
});

describe('M5-18 cv_extract (S08)', () => {
  it('aucun chargement en tables M5 : référence d’objet seulement (pour M2)', async () => {
    const zip = writeZip({ 'reports.txt': 'SYNTH' });
    const r = await runConnector(
      new CvExtractConnector(),
      ctx('S08', new FixtureHttpClient({ [CV_EXTRACT_URL]: zip }), { coverageTo: '2026-07-31' }),
      opts,
    );
    expect(r.status).toBe('success');
    expect(r.changes.map((c) => c.observation.table)).toEqual(['rawExtracts']);
    expect(r.changes[0]?.observation.normalized).toMatchObject({
      kind: 'cv_extract',
      coverageTo: '2026-07-31',
    });
    expect(JSON.stringify(r.changes)).not.toContain('SYNTH');
  });
});

describe('M5-20 hc_announcements (S12)', () => {
  it('@REQ-M5-026 dédoublonnage par URL entre la page et le flux Atom', async () => {
    const page = 'https://www.canada.ca/en/annonces.html';
    const atom = 'https://exemple.test/atom';
    const http = new FixtureHttpClient({
      [page]:
        '<main><ul><li>2027-02-01 <a href="/en/avis-synth.html?utm_source=x">Avis SYNTH sur l’étiquetage</a></li></ul></main>',
      [atom]:
        '<feed><entry><title>Avis SYNTH sur l’étiquetage</title><link href="https://www.canada.ca/en/avis-synth.html"/><id>1</id><updated>2027-02-01T10:00:00Z</updated></entry><entry><title>Ligne directrice SYNTH</title><link href="https://www.canada.ca/en/ld.html"/><id>2</id></entry></feed>',
    });
    const r = await runConnector(
      new HcAnnouncementsConnector(),
      ctx('S12', http, { urls: [page, atom] }),
      opts,
    );
    expect(r.status).toBe('success');
    expect(r.changes.map((c) => c.observation.key)).toEqual([
      'https://www.canada.ca/en/avis-synth.html',
      'https://www.canada.ca/en/ld.html',
    ]);
    expect(r.changes[1]?.observation.normalized).toMatchObject({ docKind: 'guidance' });
  });
});

describe('M5-21 justice_xml (S13)', () => {
  it('@REQ-M5-025 diff d’article sur 2 versions figées', async () => {
    const url = 'https://exemple.test/DORS-SYNTH.xml';
    const xml = (date: string, s7: string) =>
      `<Regulation lims:current-date="${date}"><Section><Label>7</Label><Text>${s7}</Text></Section><Section><Label>8</Label><Text>Inchangé</Text></Section></Regulation>`;
    const texts = [{ code: 'DORS-SYNTH', title: 'Règlement SYNTH', url, sections: ['7', '8'] }];
    const c = new JusticeXmlConnector();
    const v1 = await runConnector(
      c,
      ctx('S13', new FixtureHttpClient({ [url]: xml('2027-01-15', 'Texte A') }), { texts }),
      opts,
    );
    const prev = v1.changes[0]?.observation.normalized;
    const v2 = await runConnector(
      c,
      ctx('S13', new FixtureHttpClient({ [url]: xml('2027-02-01', 'Texte B') }), { texts }),
      {
        ...opts,
        previous: () => prev,
      },
    );
    expect(v2.changes[0]?.change.fields?.map((f) => f.field).sort()).toEqual([
      'currentTo',
      'sec:7',
    ]);
    expect(v2.changes[0]?.observation.normalized).toMatchObject({ docKind: 'regulation_final' });
  });
});

const FEE_URL = (htmlWatchDefaults('S14')?.pages[0]?.url ?? '') as string;
const feePage = (amount: string, modified: string) =>
  `<html><head><meta name="dcterms.modified" content="${modified}"></head><body><nav>menu</nav><main><h1>Frais</h1><table><tr><th>Type</th><th>Frais au 1er avril 2027</th></tr><tr><td>Présentation administrative</td><td>${amount} $</td></tr></table></main></body></html>`;

describe('M5-22 html_watch (S14)', () => {
  it('@REQ-M5-004 @REQ-M5-028 changement de frais : proposition de référentiel extraite', async () => {
    const pages = [htmlWatchDefaults('S14')!.pages[0]!];
    const c = new HtmlWatchConnector();
    const v1 = await runConnector(
      c,
      ctx('S14', new FixtureHttpClient({ [FEE_URL]: feePage('1 049', '2027-03-01') }), { pages }),
      opts,
    );
    const prev = v1.changes[0]?.observation.normalized;
    const same = await runConnector(
      c,
      ctx('S14', new FixtureHttpClient({ [FEE_URL]: feePage('1 049', '2027-03-15') }), { pages }),
      {
        ...opts,
        previous: () => prev,
      },
    );
    expect(same.changes[0]?.change.kind).toBe('unchanged');
    const v2 = await runConnector(
      c,
      ctx('S14', new FixtureHttpClient({ [FEE_URL]: feePage('1 099', '2027-03-20') }), { pages }),
      {
        ...opts,
        previous: () => prev,
      },
    );
    expect(v2.changes[0]?.change.kind).toBe('changed');
    expect(v2.changes[0]?.observation.normalized).toMatchObject({
      docKind: 'fee',
      referenceProposals: [
        {
          kind: 'fee',
          code: 'HC_FEE_ADMIN_SUB',
          amountCad: '1099.00',
          effectiveFrom: '2027-04-01',
        },
      ],
    });
  });
});

describe('M5-23 à M5-25 configurations RAMQ, INESSS, APP, LégisQuébec', () => {
  it('S15 RAMQ : mode manuel par défaut ; analyse des infolettres (téléversement)', async () => {
    const r = await runConnector(
      new HtmlWatchConnector(),
      ctx('S15', new FixtureHttpClient({})),
      opts,
    );
    expect(r.status).toBe('failed');
    expect(r.error).toContain('mode manuel');
    const html =
      '<main><a href="/SiteCollectionDocuments/professionnels/infolettres/2027/info301-27.pdf">Avis aux fabricants</a><a href="/SiteCollectionDocuments/professionnels/infolettres/2027/info305-27.pdf">Mise à jour</a></main>';
    expect(parseRamq(html, 'https://ramq.gouv.qc.ca/').map((e) => e.url)[0]).toContain(
      'info305-27',
    );
    const m = await runConnector(new HtmlWatchConnector(), ctx('S15', new DisabledHttpClient()), {
      ...opts,
      enabled: false,
      upload: { file: new TextEncoder().encode(html), filename: 'S15-liste.html' },
    });
    expect(m.status).toBe('manual');
    expect(m.changes).toHaveLength(2);
  });

  it('S16 INESSS : avis au ministre (nouveaux PDF), texte de recherche', async () => {
    const url = htmlWatchDefaults('S16')!.pages[0]!.url;
    const html =
      '<main><a href="/fileadmin/doc/INESSS/Inscription_medicaments/Avis_au_ministre/Fevrier_2027/Synthetamine_SYNTH.pdf">Synthetamine (SYNTH)</a></main>';
    expect(parseInesss(html, url)[0]?.title).toContain('Synthetamine');
    const r = await runConnector(
      new HtmlWatchConnector(),
      ctx('S16', new FixtureHttpClient({ [url]: html }), {
        pages: [htmlWatchDefaults('S16')!.pages[0]],
      }),
      opts,
    );
    expect(r.changes[0]?.observation.normalized).toMatchObject({
      jurisdiction: 'quebec',
      searchText: expect.stringContaining('Synthetamine'),
    });
  });

  it('@REQ-M5-020 S17 et S18 : pages surveillées sur jeux figés', async () => {
    for (const code of ['S17', 'S18']) {
      const cfg = htmlWatchDefaults(code)!;
      const fx = Object.fromEntries(
        cfg.pages.map((p) => [p.url, `<main>Page SYNTH ${p.title}</main>`]),
      );
      const r = await runConnector(
        new HtmlWatchConnector(),
        ctx(code, new FixtureHttpClient(fx)),
        opts,
      );
      expect(r.status).toBe('success');
      expect(r.changes).toHaveLength(cfg.pages.length);
    }
  });
});
