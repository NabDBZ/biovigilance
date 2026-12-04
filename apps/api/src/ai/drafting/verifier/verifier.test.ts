// IA-01 L4 : vérificateur déterministe (§5.3 point 4) — citations, extraits mot pour mot, passages
// hors paquet, nombres, dates et doses non justifiés, seuil de rejet. Il protège la conformité :
// chaque règle est testée dans les deux sens (rejet et acceptation), en FR et en EN.
// Données 100 % synthétiques (produit fictif « Velquorastat »).
import type { AiInputItem, AiSectionOutput } from '@biovigil/contracts/ai';
import { describe, expect, it } from 'vitest';
import { addSupport, emptySupport, extractFacts, isSupported, numberCandidates } from './facts.js';
import { normalizeWhitespace, verifySection, verifySentence } from './verifier.js';

const H = 'a'.repeat(64);
const uuid = (n: number) => `019acb00-0000-7000-9000-${String(n).padStart(12, '0')}`;

const P1: AiInputItem = {
  label: 'P1',
  inputType: 'monograph_passage',
  passageId: uuid(1) as never,
  sourceDocumentId: uuid(100) as never,
  sectionPath: ['PART I', 'OVERDOSAGE'],
  pageStart: 6,
  pageEnd: 6,
  text: 'Doses up to 200 mg/day of VELQUORASTAT were\n  tolerated in healthy volunteers. CYP3A4 inhibitors increase exposure 2.5-fold.',
  sha256: H,
};
const P2: AiInputItem = {
  label: 'P2',
  inputType: 'pubmed_abstract',
  passageId: uuid(2) as never,
  sourceDocumentId: uuid(101) as never,
  sectionPath: ['Abstract', 'Case presentation'],
  text: 'A synthetic subject developed elevated transaminases on 15 March 2025, three weeks after starting 20 mg daily.',
  sha256: H,
};
const P3: AiInputItem = {
  label: 'P3',
  inputType: 'hc_public_notice',
  passageId: uuid(3) as never,
  sourceDocumentId: uuid(102) as never,
  sectionPath: ['Recall'],
  text: 'Rappel de Velquorastat 10 mg publié le 2025-06-30 (1 234 boîtes) ; taux de 0,5 %.',
  sha256: H,
};
const A1: AiInputItem = {
  label: 'P4',
  inputType: 'snapshot_aggregate',
  name: 'interval_case_count',
  value: 17,
  snapshotSha256: H,
};
const A2: AiInputItem = {
  label: 'P5',
  inputType: 'snapshot_aggregate',
  name: 'report.period_end',
  value: '2025-12-31',
  snapshotSha256: H,
};
const ITEMS = [P1, P2, P3, A1, A2];
const MAP = new Map(ITEMS.map((i) => [i.label, i] as const));
const AGG = ['interval_case_count: 17', 'report.period_end: 2025-12-31'];

const sentence = (text: string, ...citations: [string, string][]) => ({
  text,
  citations: citations.map(([passage, quote]) => ({ passage, quote })),
});
const reasonsOf = (s: ReturnType<typeof sentence>) =>
  verifySentence(s, MAP, AGG).map((r) => r.reason);

describe('REQ-IA-007 IA-01 L4 vérificateur — citations', () => {
  it('rejette une phrase sans citation', () => {
    expect(reasonsOf(sentence('Velquorastat is well tolerated.'))).toEqual(['no_citation']);
  });

  it('rejette une citation vers un passage hors du paquet', () => {
    const r = verifySentence(sentence('Text.', ['P9', 'Text']), MAP, AGG);
    expect(r).toEqual([{ reason: 'unknown_passage', passage: 'P9' }]);
  });

  it('rejette un extrait qui n’est pas une sous-chaîne exacte', () => {
    // Mot changé, casse changée, ponctuation changée, extrait vide après normalisation.
    for (const quote of [
      'Doses up to 300 mg/day',
      'doses up to 200 mg/day',
      'Doses up to 200 mg/day of VELQUORASTAT were tolerated in healthy volunteers!',
      '   ',
      'tolérées',
    ]) {
      expect(reasonsOf(sentence('Tolerated.', ['P1', quote])), quote).toContain('quote_mismatch');
    }
  });

  it('accepte un extrait exact après normalisation des espaces seulement', () => {
    const quote = 'Doses up to 200 mg/day of VELQUORASTAT were tolerated   in healthy volunteers.';
    expect(reasonsOf(sentence('Doses up to 200 mg/day were tolerated.', ['P1', quote]))).toEqual(
      [],
    );
    expect(normalizeWhitespace(' a \n\t b ')).toBe('a b');
  });

  it('la normalisation ne touche ni aux accents ni aux espaces insécables du texte source', () => {
    expect(reasonsOf(sentence('Recall.', ['P3', 'Rappel de Velquorastat']))).toEqual([]);
    expect(reasonsOf(sentence('Recall.', ['P3', 'Rappel de Velquorastat 10 MG']))).toContain(
      'quote_mismatch',
    );
  });

  it('accepte une citation d’agrégat (`nom: valeur`)', () => {
    expect(
      reasonsOf(sentence('17 cases were received.', ['P4', 'interval_case_count: 17'])),
    ).toEqual([]);
  });

  it('une citation invalide ne justifie pas les chiffres de la phrase', () => {
    // P2 contient « 20 mg » mais l'extrait est faux : la dose n'est pas justifiée.
    const r = reasonsOf(sentence('The dose was 20 mg.', ['P2', 'inexistant']));
    expect(r).toEqual(['quote_mismatch', 'unsupported_dose']);
  });

  it('cumule les motifs de plusieurs citations', () => {
    const r = verifySentence(
      sentence('Text.', ['P1', 'Doses up to'], ['P8', 'x'], ['P2', 'wrong']),
      MAP,
      AGG,
    );
    expect(r).toEqual([
      { reason: 'unknown_passage', passage: 'P8' },
      { reason: 'quote_mismatch', passage: 'P2' },
    ]);
  });
});

describe('REQ-IA-006 IA-01 L4 vérificateur — nombres, dates, doses', () => {
  const cite2: [string, string] = ['P2', 'A synthetic subject developed elevated transaminases'];
  const cite1: [string, string] = ['P1', 'Doses up to 200 mg/day'];
  const cite3: [string, string] = ['P3', 'Rappel de Velquorastat 10 mg'];

  it('accepte les nombres présents dans le passage cité', () => {
    expect(reasonsOf(sentence('Exposure increased 2.5-fold.', cite1))).toEqual([]);
    expect(reasonsOf(sentence('Elevated after three weeks.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Elevated after 3 weeks.', cite2))).toEqual([]);
  });

  it('rejette un nombre absent du passage cité et des agrégats', () => {
    const r = verifySentence(sentence('Elevated after 4 weeks in 2 subjects.', cite2), MAP, AGG);
    expect(r).toEqual([{ reason: 'unsupported_number', tokens: ['4', '2'] }]);
  });

  it('rejette un nombre en lettres non justifié (FR et EN)', () => {
    expect(reasonsOf(sentence('Five subjects were affected.', cite2))).toEqual([
      'unsupported_number',
    ]);
    expect(reasonsOf(sentence('Cinq sujets ont été touchés.', cite2))).toEqual([
      'unsupported_number',
    ]);
    expect(reasonsOf(sentence('Twenty-three cases.', cite2))).toEqual(['unsupported_number']);
    // « one », « un », « une » ne sont pas lus comme des nombres.
    expect(reasonsOf(sentence('Un sujet a présenté une élévation.', cite2))).toEqual([]);
  });

  it('un nombre présent dans un passage NON cité ne justifie pas la phrase', () => {
    // 200 est dans P1, pas dans P2.
    expect(reasonsOf(sentence('Doses of 200 mg/day were used.', cite2))).toEqual([
      'unsupported_dose',
    ]);
  });

  it('accepte un nombre fourni par les agrégats même sans les citer', () => {
    expect(reasonsOf(sentence('17 subjects developed transaminase elevation.', cite2))).toEqual([]);
  });

  it('rejette un identifiant alphanumérique inventé (code, gène, variante)', () => {
    expect(reasonsOf(sentence('CYP2D6 inhibitors increase exposure.', cite1))).toEqual([
      'unsupported_number',
    ]);
    expect(reasonsOf(sentence('CYP3A4 inhibitors increase exposure.', cite1))).toEqual([]);
    expect(reasonsOf(sentence('cyp3a4 inhibitors increase exposure.', cite1))).toEqual([]);
  });

  it('dates : jour exact exigé, formats FR, EN et ISO', () => {
    expect(reasonsOf(sentence('Onset on 15 March 2025.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Onset on March 15, 2025.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Début le 15 mars 2025.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Onset on 2025-03-15.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Onset on 16 March 2025.', cite2))).toEqual(['unsupported_date']);
    expect(reasonsOf(sentence('Onset on 15 April 2025.', cite2))).toEqual(['unsupported_date']);
  });

  it('dates : un mois est justifié par une date de ce mois, jamais l’inverse', () => {
    expect(reasonsOf(sentence('Onset in March 2025.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Publié en juin 2025.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('Onset in May 2025.', cite2))).toEqual(['unsupported_date']);
  });

  it('dates : année seule = nombre ; justifiée par une date du passage ou des agrégats', () => {
    expect(reasonsOf(sentence('Onset in 2025.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('Onset in 2024.', cite2))).toEqual(['unsupported_number']);
  });

  it('dates : les agrégats justifient la fin de période', () => {
    expect(reasonsOf(sentence('The period ended on 31 December 2025.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('The period ended on 2025-12-30.', cite2))).toEqual([
      'unsupported_date',
    ]);
  });

  it('dates numériques ambiguës : les deux lectures sont admises', () => {
    expect(reasonsOf(sentence('Published 30/06/2025.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('Published 06/30/2025.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('Published 07/30/2025.', cite3))).toEqual(['unsupported_date']);
  });

  it('doses : même valeur et même unité exigées', () => {
    expect(reasonsOf(sentence('The subject took 20 mg daily.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('The subject took 20mg daily.', cite2))).toEqual([]);
    expect(reasonsOf(sentence('The subject took 20 mL daily.', cite2))).toEqual([
      'unsupported_dose',
    ]);
    expect(reasonsOf(sentence('The subject took 25 mg daily.', cite2))).toEqual([
      'unsupported_dose',
    ]);
    expect(reasonsOf(sentence('Up to 200 mg/d was tolerated.', cite1))).toEqual([]);
    expect(reasonsOf(sentence('Up to 200 mg/kg was tolerated.', cite1))).toEqual([
      'unsupported_dose',
    ]);
  });

  it('nombres français : milliers par espace, virgule décimale, pourcentage', () => {
    expect(reasonsOf(sentence('1 234 boîtes rappelées.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('1234 boxes were recalled.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('1,234 boxes were recalled.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('Un taux de 0,5 % est rapporté.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('A rate of 0.5% is reported.', cite3))).toEqual([]);
    expect(reasonsOf(sentence('A rate of 0.6% is reported.', cite3))).toEqual([
      'unsupported_number',
    ]);
    // « pour cent » n'est pas le nombre 100.
    expect(reasonsOf(sentence('Un taux de 0,5 pour cent.', cite3))).toEqual([]);
  });

  it('cumule les motifs nombre, date et dose d’une même phrase', () => {
    const r = verifySentence(sentence('On 1 May 2025, 9 subjects took 40 mg.', cite2), MAP, AGG);
    expect(r).toEqual([
      { reason: 'unsupported_date', tokens: ['1 May 2025'] },
      { reason: 'unsupported_dose', tokens: ['40 mg'] },
      { reason: 'unsupported_number', tokens: ['9'] },
    ]);
  });
});

describe('IA-01 L4 vérificateur — extraction des faits', () => {
  it('lectures des nombres', () => {
    expect(numberCandidates('1,234')).toEqual(['1234', '1.234']);
    expect(numberCandidates('1.234')).toEqual(['1234', '1.234']);
    expect(numberCandidates('1,234,567')).toEqual(['1234567']);
    expect(numberCandidates('1 234,5')).toEqual(['1234.5']);
    expect(numberCandidates('2,5')).toEqual(['2.5']);
    expect(numberCandidates('0.10')).toEqual(['0.1']);
  });

  it('classe dates, doses, identifiants, nombres et ordinaux', () => {
    const facts = extractFacts(
      'On 2025-01-31, the 2nd subject took 10 µg; COVID-19 status; 12 cases; dix-sept cas.',
    );
    expect(facts.map((f) => `${f.kind}:${f.raw}`)).toEqual([
      'date:2025-01-31',
      'dose:10 µg',
      'number:2nd',
      'code:COVID-19',
      'number:12',
      'number:dix-sept',
    ]);
    const w = facts.find((f) => f.raw === 'dix-sept');
    expect(w).toMatchObject({ values: ['17'] });
  });

  it('une date impossible (31 février) n’est lue qu’au mois près, le jour reste un nombre', () => {
    expect(extractFacts('31 February 2025').map((f) => `${f.kind}:${f.raw}`)).toEqual([
      'date:February 2025',
      'number:31',
    ]);
  });

  it('les espaces typographiques sont normalisés', () => {
    expect(extractFacts('1 234 mg')).toMatchObject([
      { kind: 'dose', values: ['1234'], unit: 'mg' },
    ]);
  });

  it('justification symétrique', () => {
    const s = addSupport(emptySupport(), 'dose of 5 mg on 2025-02-03, twelve cases');
    for (const t of ['5 mg', 'February 2025', '3 February 2025', '12', 'twelve', '2025']) {
      for (const f of extractFacts(t)) expect(isSupported(f, s), t).toBe(true);
    }
    for (const t of ['5 g', 'March 2025', '13']) {
      expect(
        extractFacts(t).every((f) => isSupported(f, s)),
        t,
      ).toBe(false);
    }
  });
});

describe('IA-01 L4 vérificateur — section et seuil', () => {
  const ok = sentence('Doses up to 200 mg/day were tolerated.', ['P1', 'Doses up to 200 mg/day']);
  const bad = sentence('Doses up to 900 mg/day were tolerated.');
  const out = (sentences: ReturnType<typeof sentence>[][], nothing = false): AiSectionOutput => ({
    section: 'asr.6.3',
    paragraphs: sentences.map((s) => ({ sentences: s })),
    nothingToReport: nothing,
    gaps: ['Aucune donnée pédiatrique (synthétique).'],
  });
  const run = (o: AiSectionOutput, max = 0.2) =>
    verifySection({ section: 'asr.6.3', output: o, items: ITEMS, maxRejectedRatio: max });

  it('retire les phrases rejetées et garde les motifs', () => {
    const r = run(out([[ok, ok, ok, ok, bad], [bad]]), 0.5);
    expect(r.state).toBe('generated');
    if (r.state === 'failed') throw new Error('inattendu');
    expect(r.sentenceCount).toBe(6);
    expect(r.rejectedCount).toBe(2);
    expect(r.output.paragraphs).toEqual([{ sentences: [ok, ok, ok, ok] }]);
    expect(r.rejected.map((x) => [x.paragraph, x.sentence])).toEqual([
      [0, 4],
      [1, 0],
    ]);
    expect(r.rejected[0]?.reasons.map((x) => x.reason)).toEqual([
      'no_citation',
      'unsupported_dose',
    ]);
    expect(r.output.gaps).toEqual(['Aucune donnée pédiatrique (synthétique).']);
  });

  it('REQ-IA-007 au-delà du seuil (strictement), la section est à rédiger manuellement', () => {
    // 1 sur 5 = 20 % : égal au seuil, accepté.
    expect(run(out([[ok, ok, ok, ok, bad]])).state).toBe('generated');
    // 2 sur 5 = 40 % : au-delà.
    const r = run(out([[ok, ok, ok, bad, bad]]));
    expect(r).toMatchObject({ state: 'manual_required', manualReason: 'rejection_ratio_exceeded' });
    // Seuil 0 : une seule phrase rejetée suffit.
    expect(run(out([[ok, ok, ok, ok, bad]]), 0).state).toBe('manual_required');
    // Seuil 1 : toutes rejetées = aucune phrase à injecter, quand même manuel.
    expect(run(out([[bad]]), 1).state).toBe('manual_required');
  });

  it('« rien à signaler » est accepté sans phrase ; une sortie vide ne l’est pas', () => {
    expect(run(out([], true))).toMatchObject({ state: 'generated', sentenceCount: 0 });
    expect(run(out([]))).toMatchObject({ state: 'manual_required', manualReason: 'empty_output' });
  });

  it('une sortie pour une autre section échoue', () => {
    const r = verifySection({
      section: 'asr.6.5',
      output: out([[ok]]),
      items: ITEMS,
      maxRejectedRatio: 0.2,
    });
    expect(r).toEqual({ state: 'failed', failureReason: 'section_mismatch' });
  });
});
