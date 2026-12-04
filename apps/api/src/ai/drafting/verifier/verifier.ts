/**
 * Vérificateur **déterministe** de la sortie du modèle (IA-01 §5.3 point 4 ; code, jamais IA).
 *
 * Une phrase est **rejetée** si :
 * 1. elle n'a aucune citation (`no_citation`) ;
 * 2. elle cite un élément absent du paquet (`unknown_passage`) ;
 * 3. un extrait (`quote`) n'est pas une sous-chaîne exacte du texte de l'élément cité, après
 *    normalisation des **espaces seulement** (suites d'espaces ramenées à une espace, bords rognés ;
 *    casse, ponctuation et accents inchangés) (`quote_mismatch`) ;
 * 4. elle contient un nombre, une date ou une dose absents **à la fois** des éléments qu'elle cite
 *    (valablement) et des agrégats du paquet (`unsupported_number`, `unsupported_date`,
 *    `unsupported_dose`) — voir `facts.ts`.
 *
 * La sortie validée ne garde que les phrases acceptées (paragraphes vides retirés). Si la part des
 * phrases rejetées **dépasse** le seuil du registre (`m2.ai.verifier.max_rejected_sentence_ratio`),
 * ou si le modèle ne propose aucune phrase sans déclarer « rien à signaler », la section est
 * « à rédiger manuellement ».
 *
 * @packageDocumentation
 */
import {
  aiInputItemText,
  type AiDraftRejectedSentence,
  type AiDraftRejectionReason,
  type AiInputItem,
  type AiSectionOutput,
  type AsrHcAiSectionId,
} from '@biovigil/contracts/ai';
import { addSupport, emptySupport, extractFacts, isSupported, type Fact } from './facts.js';

/** Normalisation des espaces seulement (comparaison des extraits). */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/** Entrée du vérificateur. */
export interface VerifyInput {
  section: AsrHcAiSectionId;
  output: AiSectionOutput;
  /** Éléments du paquet réellement envoyé (passages et agrégats). */
  items: readonly AiInputItem[];
  /** Seuil de rejet (0 à 1) : au-delà, la section est à rédiger manuellement. */
  maxRejectedRatio: number;
}

/** Résultat du vérificateur. */
export type VerifyResult =
  | {
      state: 'generated' | 'manual_required';
      /** Sortie validée (phrases rejetées retirées). */
      output: AiSectionOutput;
      rejected: AiDraftRejectedSentence[];
      sentenceCount: number;
      rejectedCount: number;
      /** Motif de `manual_required` (`rejection_ratio_exceeded`, `empty_output`). */
      manualReason?: 'rejection_ratio_exceeded' | 'empty_output';
    }
  | { state: 'failed'; failureReason: 'section_mismatch' };

const KIND_REASON: Record<Fact['kind'], AiDraftRejectionReason> = {
  number: 'unsupported_number',
  code: 'unsupported_number',
  date: 'unsupported_date',
  dose: 'unsupported_dose',
};

type Reason = AiDraftRejectedSentence['reasons'][number];

/** Vérifie une phrase ; renvoie ses motifs de rejet (vide = acceptée). */
export function verifySentence(
  sentence: AiSectionOutput['paragraphs'][number]['sentences'][number],
  items: ReadonlyMap<string, AiInputItem>,
  aggregateTexts: readonly string[],
): Reason[] {
  const reasons: Reason[] = [];
  if (sentence.citations.length === 0) reasons.push({ reason: 'no_citation' });
  const cited: string[] = [];
  for (const c of sentence.citations) {
    const item = items.get(c.passage);
    if (!item) {
      reasons.push({ reason: 'unknown_passage', passage: c.passage });
      continue;
    }
    const text = aiInputItemText(item);
    const quote = normalizeWhitespace(c.quote);
    if (quote.length === 0 || !normalizeWhitespace(text).includes(quote)) {
      reasons.push({ reason: 'quote_mismatch', passage: c.passage });
      continue;
    }
    cited.push(text);
  }
  const support = emptySupport();
  for (const t of [...cited, ...aggregateTexts]) addSupport(support, t);
  const missing = new Map<AiDraftRejectionReason, string[]>();
  for (const fact of extractFacts(sentence.text)) {
    if (isSupported(fact, support)) continue;
    const reason = KIND_REASON[fact.kind];
    missing.set(reason, [...(missing.get(reason) ?? []), fact.raw]);
  }
  for (const [reason, tokens] of missing) reasons.push({ reason, tokens });
  return reasons;
}

/** Vérifie la sortie d'une section. */
export function verifySection(input: VerifyInput): VerifyResult {
  const { output } = input;
  if (output.section !== input.section)
    return { state: 'failed', failureReason: 'section_mismatch' };
  const items = new Map(input.items.map((i) => [i.label, i] as const));
  const aggregateTexts = input.items
    .filter((i) => i.inputType === 'snapshot_aggregate')
    .map((i) => aiInputItemText(i));
  const rejected: AiDraftRejectedSentence[] = [];
  let sentenceCount = 0;
  const paragraphs: AiSectionOutput['paragraphs'] = [];
  output.paragraphs.forEach((p, pi) => {
    const kept: (typeof p.sentences)[number][] = [];
    p.sentences.forEach((s, si) => {
      sentenceCount += 1;
      const reasons = verifySentence(s, items, aggregateTexts);
      if (reasons.length === 0) kept.push(s);
      else rejected.push({ paragraph: pi, sentence: si, text: s.text, reasons });
    });
    if (kept.length > 0) paragraphs.push({ sentences: kept });
  });
  const validated: AiSectionOutput = {
    section: output.section,
    paragraphs,
    nothingToReport: output.nothingToReport,
    gaps: [...output.gaps],
  };
  const base = { output: validated, rejected, sentenceCount, rejectedCount: rejected.length };
  if (output.nothingToReport) return { state: 'generated', ...base };
  if (sentenceCount === 0)
    return { state: 'manual_required', manualReason: 'empty_output', ...base };
  const ratio = rejected.length / sentenceCount;
  if (ratio > input.maxRejectedRatio || paragraphs.length === 0) {
    return { state: 'manual_required', manualReason: 'rejection_ratio_exceeded', ...base };
  }
  return { state: 'generated', ...base };
}
