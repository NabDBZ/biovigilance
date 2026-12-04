/**
 * Paquet d'entrée et sortie structurée de la rédaction assistée par IA, **par section** du RSA
 * (IA-01 §5.1, §5.3).
 *
 * - **Entrée** : seuls les types de la liste blanche {@link AI_INPUT_TYPES} (sources publiques et
 *   agrégats sans PII) ; tout autre type est refusé par l'`OutboundGuard` de `@biovigil/ai` avant
 *   tout appel. Les passages sont numérotés `P1…Pn` et présentés au modèle comme **données**, pas
 *   comme instructions.
 * - **Sortie** : JSON strict ; chaque phrase porte ses citations `{passage, quote}` (extrait mot
 *   pour mot), vérifiées ensuite par le code (lot L4), jamais par l'IA.
 *
 * Le type de passage de ce fichier est celui du paquet envoyé au modèle ; le stockage des sources
 * (`AiSourceDocument`, `AiSourcePassage`) relève du lot L3 et sera aligné à la fusion.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { localeSchema, sha256HexSchema, uuidSchema } from '../common.js';
import { asrHcAiSectionIdSchema } from './sections.js';

/**
 * Liste blanche des types d'entrée (IA-01 §5.1). Exclus d'office : Embase (licence,
 * REQ-M3-021), PDF d'articles sous licence, cas individuels (M1), line listing, initiales, âges.
 */
export const AI_INPUT_TYPES = [
  /** Titre et résumé PubMed (M3), une rubrique du résumé structuré par passage. */
  'pubmed_abstract',
  /** Passage d'un article PubMed Central en libre accès, licence vérifiée article par article. */
  'pmc_oa_passage',
  /** Passage de la monographie de produit publiée (RSI de M1), avec section et page. */
  'monograph_passage',
  /** Avis public de Santé Canada (rappels, MedEffect ; M5). */
  'hc_public_notice',
  /** Agrégat sans PII de l'instantané de compilation de M2. */
  'snapshot_aggregate',
] as const;
/** Type d'entrée permis. */
export type AiInputType = (typeof AI_INPUT_TYPES)[number];
/** Schéma d'un {@link AiInputType}. */
export const aiInputTypeSchema = z.enum(AI_INPUT_TYPES);

/** Types d'entrée textuels (passages d'une source enregistrée). */
export const AI_PASSAGE_INPUT_TYPES = [
  'pubmed_abstract',
  'pmc_oa_passage',
  'monograph_passage',
  'hc_public_notice',
] as const satisfies readonly AiInputType[];

/** Vrai si un type d'entrée figure à la liste blanche. */
export function isAllowedAiInputType(type: unknown): type is AiInputType {
  return typeof type === 'string' && (AI_INPUT_TYPES as readonly string[]).includes(type);
}

/** Étiquette d'un élément du paquet (`P1`, `P2`…), citée par le modèle. */
export const aiPassageLabelSchema = z
  .string()
  .regex(/^P[1-9]\d{0,3}$/, 'étiquette `P<n>` attendue');

/** Passage textuel d'une source enregistrée, tel qu'envoyé au modèle. */
export const aiInputPassageSchema = z
  .object({
    label: aiPassageLabelSchema,
    inputType: z.enum(AI_PASSAGE_INPUT_TYPES),
    /** Passage enregistré (lot L3). */
    passageId: uuidSchema,
    sourceDocumentId: uuidSchema,
    /** Chemin de section (ex. `["PART I", "WARNINGS AND PRECAUTIONS", "Hepatotoxicity"]`). */
    sectionPath: z.array(z.string().min(1).max(200)).max(10),
    pageStart: z.number().int().min(1).optional(),
    pageEnd: z.number().int().min(1).optional(),
    text: z.string().min(1).max(20_000),
    /** Hachage du texte du passage (intégrité de la citation). */
    sha256: sha256HexSchema,
  })
  .strict()
  .refine((p) => p.pageEnd === undefined || (p.pageStart ?? 0) <= p.pageEnd, {
    path: ['pageEnd'],
    message: 'pageEnd < pageStart',
  });
/** Passage textuel envoyé au modèle. */
export type AiInputPassage = z.infer<typeof aiInputPassageSchema>;

/** Agrégat sans PII de l'instantané de compilation (nombre de cas, taux…). */
export const aiInputAggregateSchema = z
  .object({
    label: aiPassageLabelSchema,
    inputType: z.literal('snapshot_aggregate'),
    /** Nom technique de l'agrégat (ex. `interval_case_count`). */
    name: z.string().regex(/^[a-z][a-z0-9_.]{0,99}$/),
    /** Valeur calculée par M2 (jamais par l'IA). */
    value: z.union([z.string().min(1).max(200), z.number().finite()]),
    /** Hachage de l'instantané d'origine. */
    snapshotSha256: sha256HexSchema,
  })
  .strict();
/** Agrégat envoyé au modèle. */
export type AiInputAggregate = z.infer<typeof aiInputAggregateSchema>;

/** Élément du paquet d'entrée. */
export const aiInputItemSchema = z.union([aiInputPassageSchema, aiInputAggregateSchema]);
/** Élément du paquet d'entrée. */
export type AiInputItem = AiInputPassage | AiInputAggregate;

/** Texte citable d'un élément : texte du passage, ou `nom: valeur` pour un agrégat. */
export function aiInputItemText(item: AiInputItem): string {
  return item.inputType === 'snapshot_aggregate' ? `${item.name}: ${item.value}` : item.text;
}

/** Paquet d'entrée d'une section (IA-01 §5.3, étape 2). */
export const aiDraftInputPackageSchema = z
  .object({
    reportId: uuidSchema,
    section: asrHcAiSectionIdSchema,
    /** Langue du rapport (D4). */
    language: localeSchema,
    /** Version numérotée des consignes (versionnées dans le dépôt, lot L4). */
    promptVersion: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,39}$/),
    /** Consignes de la section (texte versionné, sans donnée de cas). */
    instructions: z.string().min(1).max(20_000),
    /** Consigne de régénération saisie par le relecteur (« plus court »…), contrôlée elle aussi. */
    regenerationHint: z.string().min(1).max(500).optional(),
    items: z.array(aiInputItemSchema).max(200),
  })
  .strict()
  .refine((p) => new Set(p.items.map((i) => i.label)).size === p.items.length, {
    path: ['items'],
    message: 'étiquettes en double',
  });
/** Paquet d'entrée d'une section. */
export type AiDraftInputPackage = z.infer<typeof aiDraftInputPackageSchema>;

/** Citation d'une phrase : élément du paquet et extrait mot pour mot. */
export const aiCitationSchema = z
  .object({
    passage: aiPassageLabelSchema,
    quote: z.string().min(1).max(1_000),
  })
  .strict();
/** Citation d'une phrase. */
export type AiCitation = z.infer<typeof aiCitationSchema>;

/**
 * Phrase proposée. Une phrase sans citation reste valide **structurellement** : le vérificateur
 * (lot L4) la rejette ou la marque « à justifier » avec un motif tracé.
 */
export const aiSentenceSchema = z
  .object({
    text: z.string().min(1).max(2_000),
    citations: z.array(aiCitationSchema).max(10),
  })
  .strict();
/** Phrase proposée. */
export type AiSentence = z.infer<typeof aiSentenceSchema>;

/** Paragraphe proposé. */
export const aiParagraphSchema = z
  .object({ sentences: z.array(aiSentenceSchema).min(1).max(50) })
  .strict();
/** Paragraphe proposé. */
export type AiParagraph = z.infer<typeof aiParagraphSchema>;

/** Sortie structurée du modèle pour une section (IA-01 §5.3, étape 3). */
export const aiSectionOutputSchema = z
  .object({
    section: asrHcAiSectionIdSchema,
    paragraphs: z.array(aiParagraphSchema).max(50),
    /** Rien à signaler : la phrase « aucun cas » du gabarit s'applique (aucun paragraphe). */
    nothingToReport: z.boolean(),
    /** Lacunes signalées par le modèle (informations manquantes dans le paquet). */
    gaps: z.array(z.string().min(1).max(500)).max(50),
  })
  .strict()
  .refine((o) => !o.nothingToReport || o.paragraphs.length === 0, {
    path: ['paragraphs'],
    message: 'aucun paragraphe attendu quand nothingToReport est vrai',
  });
/** Sortie structurée du modèle pour une section. */
export type AiSectionOutput = z.infer<typeof aiSectionOutputSchema>;
