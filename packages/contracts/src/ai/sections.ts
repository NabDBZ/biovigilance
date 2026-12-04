/**
 * Sections du RSA au format Santé Canada de Biomed (`TPL-M2-ASR-HC`, IA-01 §2) et leur auteur.
 *
 * Chaque section porte un **identifiant stable** (`asr.6.5`, `asr.appendix.7`…) inscrit dans le
 * gabarit TipTap (attribut `sectionId` du titre ou du paragraphe) : le pipeline IA (lot L4) cible
 * une section par cet identifiant, jamais par son titre traduit.
 *
 * Règle du §2 : l'IA ne rédige **que** les sections marquées `ai`. Les autres sont produites par le
 * code (champs fusionnés, tabulations), par l'humain (liste à puces de la section 2) ou par
 * `@biovigil/esign` (revue du rapport).
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Auteur d'une section (IA-01 §2, colonne « Qui écrit »). */
export const ASR_SECTION_AUTHORS = [
  /** Brouillon narratif proposé par l'IA, en suggestions, relu par un humain. */
  'ai',
  /** Calculs déterministes de M2 ou champs fusionnés. */
  'deterministic',
  /** Texte du gabarit, coché ou complété par l'humain. */
  'template',
  /** Signatures électroniques (`@biovigil/esign`) : jamais l'IA. */
  'esign',
] as const;
/** Auteur d'une section. */
export type AsrSectionAuthor = (typeof ASR_SECTION_AUTHORS)[number];

/** Définition d'une section du gabarit `TPL-M2-ASR-HC`. */
export interface AsrHcSectionDef {
  /** Identifiant stable (attribut `sectionId` du gabarit). */
  id: string;
  /** Numéro affiché (`6.5`, `Appendix 7`…), vide pour l'en-tête et la page de titre. */
  number: string;
  /** Auteurs de la section ; `ai` = l'IA peut y proposer du texte narratif. */
  authors: readonly AsrSectionAuthor[];
}

const s = (id: string, number: string, ...authors: AsrSectionAuthor[]): AsrHcSectionDef => ({
  id,
  number,
  authors,
});

/** Sections du gabarit `TPL-M2-ASR-HC`, dans l'ordre du document (IA-01 §2). */
export const ASR_HC_SECTIONS = [
  s('asr.header', '', 'deterministic'),
  s('asr.title', '', 'deterministic'),
  s('asr.1', '1', 'ai', 'deterministic'),
  s('asr.2', '2', 'ai', 'template'),
  s('asr.3', '3', 'deterministic', 'ai'),
  s('asr.4', '4', 'deterministic'),
  s('asr.5', '5', 'deterministic', 'template'),
  s('asr.6', '6'),
  s('asr.6.1', '6.1', 'ai', 'template'),
  s('asr.6.2', '6.2', 'ai', 'template'),
  s('asr.6.3', '6.3', 'ai', 'template'),
  s('asr.6.4', '6.4', 'ai', 'template'),
  s('asr.6.5', '6.5', 'ai', 'template'),
  s('asr.6.6', '6.6', 'ai', 'template'),
  s('asr.6.7', '6.7', 'ai', 'template'),
  s('asr.7', '7', 'deterministic', 'ai'),
  s('asr.7.1', '7.1', 'deterministic'),
  s('asr.8', '8', 'ai', 'deterministic'),
  s('asr.9', '9', 'ai'),
  s('asr.review', '', 'esign'),
  s('asr.appendix.1', 'Appendix 1', 'deterministic'),
  s('asr.appendix.2', 'Appendix 2', 'deterministic'),
  s('asr.appendix.3', 'Appendix 3', 'deterministic'),
  s('asr.appendix.4', 'Appendix 4', 'deterministic'),
  s('asr.appendix.5', 'Appendix 5', 'deterministic'),
  s('asr.appendix.6', 'Appendix 6', 'deterministic'),
  s('asr.appendix.7', 'Appendix 7', 'deterministic'),
] as const satisfies readonly AsrHcSectionDef[];

/** Identifiant d'une section du gabarit `TPL-M2-ASR-HC`. */
export type AsrHcSectionId = (typeof ASR_HC_SECTIONS)[number]['id'];

/** Identifiants de toutes les sections, dans l'ordre du document. */
export const ASR_HC_SECTION_IDS: readonly AsrHcSectionId[] = ASR_HC_SECTIONS.map((x) => x.id);

/** Sections où l'IA peut proposer du texte (colonne « IA » du §2). */
export const ASR_HC_AI_SECTION_IDS = [
  'asr.1',
  'asr.2',
  'asr.3',
  'asr.6.1',
  'asr.6.2',
  'asr.6.3',
  'asr.6.4',
  'asr.6.5',
  'asr.6.6',
  'asr.6.7',
  'asr.7',
  'asr.8',
  'asr.9',
] as const satisfies readonly AsrHcSectionId[];

/** Section où l'IA peut proposer du texte. */
export type AsrHcAiSectionId = (typeof ASR_HC_AI_SECTION_IDS)[number];

/** Schéma d'une section ciblable par l'IA. */
export const asrHcAiSectionIdSchema = z.enum(ASR_HC_AI_SECTION_IDS);
