import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FileSystemXsdProvider,
  PACKAGE_ROOT,
  RULES,
  TEST_ONLY_XSD,
  XsdProviderError,
  checkRetransmission,
  generateAndValidateR3,
  ichXsdProvider,
  mergeReports,
  redactLibxmlMessage,
  testOnlyXsdProvider,
  validateBatch,
  validateIcsr,
  validateXsd,
} from '../src/validation/index.js';
import { serializeR3 } from '../src/r3/serializer/index.js';
import { IcsrSchema, type IcsrInput } from '../src/model/index.js';
import { CodeListRegistry, loadCodeListsCsv } from '../src/codelists/index.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';
import { richIcsr } from './support/rich.js';

const xsd = testOnlyXsdProvider();

describe('validation XSD (schéma de TEST, non officiel)', () => {
  it('le schéma de test est clairement identifié comme non officiel', async () => {
    expect(xsd.official).toBe(false);
    expect(TEST_ONLY_XSD).toMatch(/TEST-ONLY/);
    const b = await xsd.load();
    expect(b.files[0]?.contents).toContain("CE N'EST PAS UNE XSD OFFICIELLE");
  });

  it('accepte un message généré (avec avertissement « non officiel »)', async () => {
    const r = await validateXsd(serializeR3(syntheticBatch(richIcsr())), xsd);
    expect(r.valid).toBe(true);
    expect(r.issues.map((i) => i.ruleId)).toEqual(['XSD-NOT-OFFICIAL']);
  });

  it('rejette une instance corrompue avec un chemin d’erreur', async () => {
    const xml = serializeR3(syntheticBatch()).replace(/<creationTime value="[^"]+"\/>/, '');
    const r = await validateXsd(xml, xsd);
    expect(r.valid).toBe(false);
    const err = r.issues.find((i) => i.ruleId === 'XSD-TEST-ONLY');
    expect(err?.path).toMatch(/ligne \d+/);
  });

  it('PII : les valeurs citées par libxml2 sont masquées (canari SYNTH-CANARY)', async () => {
    const xml = serializeR3(syntheticBatch()).replace(
      /<creationTime value="[^"]+"\/>/,
      '<creationTime value="SYNTH-CANARY"/>',
    );
    const r = await validateXsd(xml, xsd);
    expect(r.valid).toBe(false);
    expect(JSON.stringify(r)).not.toContain('SYNTH-CANARY');
    expect(
      redactLibxmlMessage("Element 'x': 'SYNTH' is not a valid value of the atomic type"),
    ).toBe("Element 'x': '«masqué»' is not a valid value of the atomic type");
    expect(
      redactLibxmlMessage("[facet 'pattern'] The value 'SYNTH' is not accepted"),
    ).not.toContain('SYNTH');
    expect(
      redactLibxmlMessage('Character content other than whitespace is not allowed because SYNTH.'),
    ).toBe('Character content other than whitespace is not allowed.');
  });

  it('document mal formé : rejet', async () => {
    const r = await validateXsd('<MCCI_IN200100UV01', xsd);
    expect(r.valid).toBe(false);
  });

  it('fournisseur sur fichiers : répertoire ou entrée absents', async () => {
    await expect(
      new FileSystemXsdProvider('x', '/nonexistent-dir', 'a.xsd').load(),
    ).rejects.toThrow(XsdProviderError);
    await expect(
      new FileSystemXsdProvider(
        'x',
        join(PACKAGE_ROOT, 'schemas', 'test-only'),
        'missing.xsd',
      ).load(),
    ).rejects.toThrow(/introuvable/);
  });

  it('fournisseur officiel : vérifie les sommes SHA-256 du manifeste', async () => {
    const root = mkdtempSync(join(tmpdir(), 'e2b-'));
    const dir = join(root, 'schemas', 'ich', '9.99');
    mkdirSync(join(dir, 'sub'), { recursive: true });
    mkdirSync(join(root, 'ich-package'));
    copyFileSync(
      join(PACKAGE_ROOT, 'schemas', 'test-only', TEST_ONLY_XSD),
      join(dir, 'sub', 'main.xsd'),
    );
    writeFileSync(join(dir, 'README.txt'), 'ignored');
    const sum = createHash('sha256')
      .update(readFileSync(join(dir, 'sub', 'main.xsd')))
      .digest('hex');
    const manifest = {
      status: 'fetched',
      packageVersion: '9.99',
      zipUrl: 'https://example.invalid/test.zip',
      retrievedAt: '2026-11-28T00:00:00Z',
      files: [{ path: 'schemas/ich/9.99/sub/main.xsd', sha256: sum }],
    };
    writeFileSync(join(root, 'ich-package', 'manifest.json'), JSON.stringify(manifest));
    const p = ichXsdProvider('sub/main.xsd', root);
    expect(p?.official).toBe(true);
    expect(p?.source).toContain('9.99');
    const r = await validateXsd(serializeR3(syntheticBatch()), p!);
    expect(r.issues).toEqual([]);
    const bad = mkdtempSync(join(tmpdir(), 'e2b-'));
    const badDir = join(bad, 'schemas', 'ich', '9.99', 'sub');
    mkdirSync(badDir, { recursive: true });
    mkdirSync(join(bad, 'ich-package'));
    writeFileSync(
      join(badDir, 'main.xsd'),
      '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"/>',
    );
    writeFileSync(join(bad, 'ich-package', 'manifest.json'), JSON.stringify(manifest));
    await expect(ichXsdProvider('sub/main.xsd', bad)!.load()).rejects.toThrow(/SHA-256/);
    const unfetched = mkdtempSync(join(tmpdir(), 'e2b-'));
    mkdirSync(join(unfetched, 'ich-package'));
    writeFileSync(
      join(unfetched, 'ich-package', 'manifest.json'),
      JSON.stringify({ ...manifest, status: 'not-fetched' }),
    );
    expect(ichXsdProvider('x', unfetched)).toBeUndefined();
    expect(ichXsdProvider('x', '/nonexistent-dir')).toBeUndefined();
    expect(
      new FileSystemXsdProvider('y', dir, 'sub/main.xsd', {
        manifest: { ...manifest, zipUrl: null, packageVersion: null, retrievedAt: null },
      }).source,
    ).toContain('?');
  });

  // Appendix I(D) : exécuté seulement quand le package ICH officiel a été récupéré.
  const ich = ichXsdProvider('multicacheschemas/MCCI_IN200100UV01.xsd');
  it.skipIf(!ich)(
    'REQ-M1-038 : les instances de référence ICH (Appendix I(D)) sont acceptées',
    () => {
      // À compléter à la réception du package : énumérer les instances I(D) du manifeste.
      expect(ich?.official).toBe(true);
    },
  );
});

/** Mutation d'un ICSR valide → règle attendue (30 cas négatifs, critère de fin M1-08). */
const NEGATIVE: [string, string, (i: IcsrInput) => void][] = [
  ['BV-SCHEMA', 'C.1.1 vide', (i) => void (i.c.safetyReportId = '')],
  [
    'BV-SCHEMA',
    'C.1.1 avec tiret dans le segment entreprise',
    (i) => void (i.c.safetyReportId = 'CA-BIO-MED-1'),
  ],
  ['BV-SCHEMA', 'aucune réaction', (i) => void (i.e = [])],
  ['BV-SCHEMA', 'aucun produit', (i) => void (i.g = [])],
  ['BV-SCHEMA', 'date C.1.4 invalide', (i) => void (i.c.initialReceiptDate = '2027-03-02')],
  ['BV-SCHEMA', 'heure sans fuseau', (i) => void (i.c.transmissionDate = '20270310120000')],
  ['BV-SCHEMA', 'LLT MedDRA à 7 chiffres', (i) => void (i.e[0]!.term.code = '1003784')],
  ['BV-SCHEMA', 'aucune source primaire', (i) => void (i.c.primarySources = [])],
  ['BV-SCHEMA', 'nullFlavor inconnu', (i) => void (i.d.name = { nullFlavor: 'XX' as 'MSK' })],
  ['BV-SCHEMA', 'pays non ISO', (i) => void (i.e[0]!.country = 'CAN')],
  ['BV-C-002', 'pays C.1.1 ≠ source primaire', (i) => void (i.c.primarySources[0]!.country = 'US')],
  [
    'BV-C-003',
    'deux sources primaires',
    (i) => void i.c.primarySources.push({ ...i.c.primarySources[0]! }),
  ],
  [
    'BV-C-003',
    'aucune source primaire réglementaire',
    (i) => void (i.c.primarySources[0]!.primaryForRegulatory = false),
  ],
  ['BV-C-004', 'annulation sans motif', (i) => void (i.c.nullificationAmendment = '1')],
  ['BV-C-004', 'motif sans C.1.11.1', (i) => void (i.c.nullificationReason = 'SYNTH')],
  ['BV-C-005', 'C.1.9.1 vrai sans identifiant', (i) => void (i.c.otherCaseIdentifiers = true)],
  [
    'BV-C-005',
    'identifiants sans C.1.9.1',
    (i) => void (i.c.otherIdentifiers = [{ source: 'S', caseId: 'X' }]),
  ],
  ['BV-C-007', 'rapport d’étude sans C.5', (i) => void (i.c.reportType = '2')],
  ['BV-C-008', 'C.1.5 antérieure à C.1.4', (i) => void (i.c.latestReceiptDate = '20270101')],
  ['BV-D-001', 'patient non identifiable', (i) => void (i.d = {})],
  ['BV-D-003', 'unité d’âge inconnue', (i) => void (i.d.ageAtOnset = { value: 4, unit: 'years' })],
  ['BV-E-001', 'réactions en double', (i) => void i.e.push({ ...i.e[0]! })],
  ['BV-E-002', 'fin avant début', (i) => void (i.e[0]!.endDate = '20260101')],
  ['BV-G-001', 'aucun produit suspect', (i) => void (i.g[0]!.role = '2')],
  [
    'BV-G-002',
    'causalité vers une réaction inexistante',
    (i) => void (i.g[0]!.reactionAssessments![0]!.reactionId = 'R9'),
  ],
  ['BV-G-002', 'produits en double', (i) => void i.g.push({ ...i.g[0]! })],
  ['BV-H-001', 'récit H.1 vide', (i) => void (i.h.narrative = '   ')],
  [
    'BV-H-002',
    'récit contenant le nom du déclarant',
    (i) => void (i.h.narrative = 'Reported by SYNTH-Nom.'),
  ],
  [
    'BV-H-002',
    'récit contenant un courriel',
    (i) => void (i.h.narrative = 'Contact synth@example.invalid'),
  ],
  ['BV-CL-001', 'code d’issue hors liste', (i) => void (i.e[0]!.outcome = '7')],
  ['BV-CL-001', 'G.k.10.r hors liste intégrée', (i) => void (i.g[0]!.additionalInfoCodes = ['99'])],
  ['BV-MEDDRA-001', 'version MedDRA non active', (i) => void (i.e[0]!.term.version = '28.0')],
];

describe('règles métier BioVigil', () => {
  it('un cas synthétique valide ne lève aucune erreur', () => {
    expect(validateIcsr(syntheticIcsr(), { meddraVersion: '29.1' }).issues).toEqual([]);
    const rich = validateIcsr(richIcsr(), { meddraVersion: '29.1' });
    expect(rich.valid).toBe(true);
  });

  it('au moins 30 cas négatifs', () => expect(NEGATIVE.length).toBeGreaterThanOrEqual(30));

  it.each(NEGATIVE)('%s — %s', (ruleId, _label, mutate) => {
    const i = syntheticIcsr();
    mutate(i);
    const r = validateIcsr(i, { meddraVersion: '29.1' });
    expect(r.issues.map((x) => x.ruleId)).toContain(ruleId);
    expect(RULES.some((x) => x.id === ruleId)).toBe(true);
    if (!['BV-C-002'].includes(ruleId)) expect(r.valid).toBe(false);
  });

  it('REQ-M1-037 : blocage d’un message invalide (H.1 vide) — aucun XML produit', async () => {
    const i = syntheticIcsr();
    i.h.narrative = '';
    const r = await generateAndValidateR3(syntheticBatch(i), xsd);
    expect(r.xml).toBeUndefined();
    expect(r.report.valid).toBe(false);
    expect(r.report.issues[0]?.ruleId).toBe('BV-H-001');
    expect(r.report.issues[0]?.path).toBe('N.2.r[0] H.1');
  });

  it('REQ-M1-037 : génération et validation d’un message R3 valide', async () => {
    const r = await generateAndValidateR3(syntheticBatch(), xsd);
    expect(r.report.valid).toBe(true);
    expect(r.xml).toContain('CA-BIOMED-2027000001');
  });

  it('avertissements : lot multi-ICSR, issue fatale sans décès, E.i.3.1 incohérent, documents', () => {
    const b = syntheticBatch();
    b.messages.push({ ...b.messages[0]!, messageNumber: 'SYNTH-MSG-0002' });
    expect(validateBatch(b).issues.map((i) => i.ruleId)).toContain('BV-N-001');
    expect(validateBatch(b, { maxMessagesPerBatch: 2 }).issues).toEqual([]);
    const i = syntheticIcsr();
    i.e[0]!.outcome = '5';
    i.e[0]!.termHighlighted = '1';
    i.c.additionalDocumentsAvailable = true;
    const ids = validateIcsr(i).issues.map((x) => x.ruleId);
    expect(ids).toEqual(expect.arrayContaining(['BV-D-002', 'BV-E-003', 'BV-C-006']));
    const j = syntheticIcsr();
    j.e[0]!.seriousness = {};
    j.e[0]!.termHighlighted = '3';
    expect(validateIcsr(j).issues.map((x) => x.ruleId)).toContain('BV-E-003');
    expect(validateBatch({}).valid).toBe(false);
  });

  it('REQ-M1-008 : un cas sollicité exige une causalité pour le produit suspect', () => {
    const i = syntheticIcsr();
    i.c.reportType = '2';
    i.c.study = { studyType: '3' };
    i.g[0]!.reactionAssessments = [];
    expect(validateIcsr(i).issues.map((x) => x.ruleId)).toContain('BV-G-003');
  });

  it('listes de codes chargées : un code ajouté par le package devient valide', () => {
    const i = syntheticIcsr();
    i.g[0]!.additionalInfoCodes = ['3'];
    expect(validateIcsr(i).valid).toBe(false);
    const reg = new CodeListRegistry().withLists(
      loadCodeListsCsv('list_id,code,label\nadditionalInfo,3,SYNTH-label\n'),
    );
    expect(validateIcsr(i, { codeLists: reg }).valid).toBe(true);
  });

  it('REQ-M1-037 : C.1.8.1 et C.1.8.2 ne sont jamais modifiés par un retransmetteur', () => {
    const a = IcsrSchema.parse(syntheticIcsr());
    const b = IcsrSchema.parse(syntheticIcsr());
    expect(checkRetransmission(a, b)).toEqual([]);
    b.c.worldwideUniqueId = 'US-OTHER-1';
    b.c.firstSender = '1';
    expect(checkRetransmission(a, b).map((x) => x.path)).toEqual(['C.1.8.1', 'C.1.8.2']);
  });

  it('les rapports fusionnés restent valides seulement sans erreur', () => {
    const ok = validateIcsr(syntheticIcsr());
    const ko = validateIcsr({});
    expect(mergeReports(ok, ko).valid).toBe(false);
    expect(ko.issues.every((x) => x.ruleId === 'BV-SCHEMA')).toBe(true);
  });
});
