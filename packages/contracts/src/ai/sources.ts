/**
 * Sources et passages traçables de la rédaction assistée du RSA (IA-01 §3, §5.2, §6 ; lot L3).
 *
 * Une **source** (`AiSourceDocument`) est un document public enregistré : résumé PubMed, article
 * PMC en libre accès, monographie du produit (RSI M1), avis public de Santé Canada (M5) ou agrégat
 * sans PII d'un instantané M2. Elle est découpée en **passages** citables, chacun localisé par
 * son chemin de section, ses pages et ses décalages dans le **texte de la page**.
 *
 * **Texte de la page** (règle `page-text-v1`, partagée avec la visionneuse pdf.js, IA-01 §6) :
 * - PDF : concaténation, dans l'ordre, des `str` des éléments de `page.getTextContent()` de
 *   pdf.js, suivis de `"\n"` quand l'élément porte `hasEOL` ; aucune autre normalisation ;
 * - texte (résumé, avis) : la page unique est le texte canonique de la source, tel quel.
 *
 * Les décalages sont en unités UTF-16 (indices de chaîne JavaScript). `charStart` se lit dans la
 * page `pageStart`, `charEnd` (exclusif) dans la page `pageEnd` ; un passage sur plusieurs pages
 * se reconstruit par {@link sliceSourceText} (morceaux de page joints par {@link AI_PAGE_JOIN}).
 *
 * **Aucune PII** : jamais de contact d'auteur, d'initiales, d'âge ni de cas individuel (IA-01 §8).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type { ApiRouteDef } from '../api/route.js';
import {
  isoInstantSchema,
  pageRequestQuerySchema,
  pageSchema,
  sha256HexSchema,
  uuidSchema,
} from '../common.js';
import type { EntityTypeDef } from '../manifest.js';
import type { AiDraftPermissionCode } from './permissions.js';

// ───────────────────────────── Constantes ─────────────────────────────

/**
 * Liste blanche des types de source (IA-01 §5.1, `OutboundGuard`). Tout autre type (Embase, PDF
 * sous licence, cas individuels…) est refusé par les schémas et par la base.
 */
export const AI_SOURCE_TYPES = [
  'pubmed_abstract',
  'pmc_oa_article',
  'monograph',
  'hc_public_notice',
  'snapshot_aggregate',
] as const;
/** Type de source admis. */
export type AiSourceType = (typeof AI_SOURCE_TYPES)[number];
/** Schéma d'un {@link AiSourceType}. */
export const aiSourceTypeSchema = z.enum(AI_SOURCE_TYPES);

/** Version de la règle de construction du texte d'une page (voir l'en-tête). */
export const AI_PAGE_TEXT_RULE = 'page-text-v1';
/** Séparateur entre les morceaux de pages d'un passage qui couvre plusieurs pages. */
export const AI_PAGE_JOIN = '\n';

/**
 * Permission de lecture des sources et passages (déclarée dans `AI_DRAFT_PERMISSIONS`). Le flag
 * de la fonction est `AI_ASR_DRAFTING_FLAG` (`m2.ai.asr_drafting.enabled`, `./config.ts`).
 */
export const AI_SOURCE_READ_PERMISSION = 'm2.ai_draft.read' satisfies AiDraftPermissionCode;
/** Permission d'ingestion des sources (déclarée dans `AI_DRAFT_PERMISSIONS`). */
export const AI_SOURCE_INGEST_PERMISSION = 'm2.ai_draft.ingest' satisfies AiDraftPermissionCode;

/** Type d'entité audité (déclaré au manifeste de M2 par `AI_SOURCE_ENTITY_TYPES`). */
export const AI_SOURCE_ENTITY_TYPE = 'ai_source_document';

/** Types d'entité des sources IA, inclus dans `M2_ENTITY_TYPES` (aucune PII ; ajout seulement). */
export const AI_SOURCE_ENTITY_TYPES: readonly EntityTypeDef[] = [
  {
    module: 'm2',
    type: AI_SOURCE_ENTITY_TYPE,
    labelKey: 'm2.entities.ai_source_document',
    regulated: true,
    piiPaths: [],
    retentionClass: 'M2_RETENTION_25Y',
    urlPath: (id) => `/m2/ai/sources/${id}`,
    searchable: false,
  },
];

// ───────────────────────────── Origine ─────────────────────────────

const pmid = z.string().regex(/^\d{1,9}$/, 'PMID numérique attendu');
const doi = z.string().regex(/^10\.\d{4,9}\/\S+$/, 'DOI attendu (10.xxxx/…)');
/** Référence d'un avis M5 : `recall:<nid>` ou `hc_announcement:<uuid>`. */
export const aiM5NoticeRefSchema = z
  .string()
  .regex(/^(recall:[A-Za-z0-9_.-]{1,64}|hc_announcement:[0-9a-f-]{36})$/, 'référence d’avis M5');
/** Code de langue court (`fr`, `en`, BCP 47 ≤ 8). */
export const aiLanguageSchema = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{1,4})?$/);

/** Référence d'origine d'une source (au moins une, selon le type). */
export const aiSourceOriginSchema = z
  .object({
    pmid: pmid.optional(),
    doi: doi.optional(),
    m3ArticleId: uuidSchema.optional(),
    documentVersionId: uuidSchema.optional(),
    m5NoticeRef: aiM5NoticeRefSchema.optional(),
  })
  .strict();
/** Référence d'origine. */
export type AiSourceOrigin = z.infer<typeof aiSourceOriginSchema>;

// ───────────────────────────── Vues ─────────────────────────────

/** Date civile `AAAA-MM-JJ`. */
export const aiCalendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'AAAA-MM-JJ attendu');
/** Date de publication telle que connue : `AAAA`, `AAAA-MM` ou `AAAA-MM-JJ`. */
export const aiPartialDateSchema = z
  .string()
  .regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, 'AAAA, AAAA-MM ou AAAA-MM-JJ attendu');

/**
 * Métadonnées bibliographiques d'un article (annexe 7, Vancouver ; demande
 * `2026-12-04-ia-l5-metadonnees-bibliographiques`). Lues dans l'article M3 d'origine (XML PubMed) ;
 * aucune PII : auteurs au format NLM « Nom AB », jamais d'affiliation, de courriel ni de contact.
 */
export const aiBibliographicSchema = z
  .object({
    authors: z.array(z.string().min(1).max(200)).max(100),
    /** Abréviation NLM de la revue (sinon son titre). */
    journal: z.string().min(1).max(300).optional(),
    publishedOn: aiPartialDateSchema.optional(),
    volume: z.string().min(1).max(50).optional(),
    issue: z.string().min(1).max(50).optional(),
    pages: z.string().min(1).max(50).optional(),
  })
  .strict();
/** Métadonnées bibliographiques d'un article. */
export type AiBibliographic = z.infer<typeof aiBibliographicSchema>;

/** Source enregistrée. */
export const aiSourceDocumentSchema = z
  .object({
    id: uuidSchema,
    type: aiSourceTypeSchema,
    origin: aiSourceOriginSchema,
    title: z.string().min(1),
    language: aiLanguageSchema,
    licence: z.string().min(1),
    url: z.string().url().nullable(),
    sha256: sha256HexSchema,
    pageCount: z.number().int().min(1),
    /** Méthode d'extraction et règle du texte de page (ex. `pdfjs-dist@6.5.438;page-text-v1`). */
    extractor: z.string().min(1),
    retrievedAt: isoInstantSchema,
    createdAt: isoInstantSchema,
    /** Date de révision de la monographie (demande L6) ; `null` si inconnue. */
    revisedOn: aiCalendarDateSchema.nullable().optional(),
    /** Date de publication d'un avis ou d'un article (demande L6) ; `null` si inconnue. */
    publishedOn: aiPartialDateSchema.nullable().optional(),
    /** Métadonnées bibliographiques (articles ; demande L5) ; `null` pour les autres sources. */
    bibliographic: aiBibliographicSchema.nullable().optional(),
    /**
     * Vrai si la source a un PDF lisible par `GET …/sources/{documentId}/file` (fichier stocké ou
     * copie M3 filigranée).
     */
    hasFile: z.boolean().optional(),
    /** Copie M3 d'où vient le texte intégral : le PDF se lit par la vue filigranée de M3. */
    m3CopyId: uuidSchema.nullable().optional(),
  })
  .strict();
/** Source enregistrée. */
export type AiSourceDocument = z.infer<typeof aiSourceDocumentSchema>;

/** Localisation d'un passage (pages 1…n, décalages UTF-16 dans le texte de la page). */
export const aiPassageLocationSchema = z
  .object({
    pageStart: z.number().int().min(1),
    pageEnd: z.number().int().min(1),
    charStart: z.number().int().min(0),
    charEnd: z.number().int().min(0),
  })
  .strict()
  .refine((l) => l.pageEnd >= l.pageStart, { message: 'pageEnd < pageStart', path: ['pageEnd'] })
  .refine((l) => l.pageEnd > l.pageStart || l.charEnd >= l.charStart, {
    message: 'charEnd < charStart',
    path: ['charEnd'],
  });
/** Localisation d'un passage. */
export type AiPassageLocation = z.infer<typeof aiPassageLocationSchema>;

/** Passage citable. */
export const aiSourcePassageSchema = z
  .object({
    id: uuidSchema,
    documentId: uuidSchema,
    ordinal: z.number().int().min(0),
    /** ex. `["PART I", "WARNINGS AND PRECAUTIONS", "Hepatotoxicity"]`, `["Abstract", "Background"]`. */
    sectionPath: z.array(z.string().min(1)).min(1),
    pageStart: z.number().int().min(1),
    pageEnd: z.number().int().min(1),
    charStart: z.number().int().min(0),
    charEnd: z.number().int().min(0),
    text: z.string().min(1),
    sha256: sha256HexSchema,
  })
  .strict();
/** Passage citable. */
export type AiSourcePassage = z.infer<typeof aiSourcePassageSchema>;

/** Texte d'une page (référence des décalages). */
export const aiSourcePageTextSchema = z
  .object({
    pageNumber: z.number().int().min(1),
    text: z.string(),
    sha256: sha256HexSchema,
  })
  .strict();
/** Texte d'une page. */
export type AiSourcePageText = z.infer<typeof aiSourcePageTextSchema>;

/** Passage avec sa source et le texte des pages couvertes, pour le surlignage (IA-01 §6). */
export const aiSourcePassageDetailSchema = z
  .object({
    passage: aiSourcePassageSchema,
    document: aiSourceDocumentSchema,
    /** Pages `pageStart` à `pageEnd`, dans l'ordre. */
    pages: z.array(aiSourcePageTextSchema).min(1),
    /** Vrai si le passage se reconstruit à l'identique depuis les pages et que son empreinte concorde. */
    integrityOk: z.boolean(),
  })
  .strict();
/** Passage avec sa source et ses pages. */
export type AiSourcePassageDetail = z.infer<typeof aiSourcePassageDetailSchema>;

/** Page de passages d'une source (ordre croissant). */
export const aiSourcePassageListSchema = pageSchema(aiSourcePassageSchema);
/** Page de passages. */
export type AiSourcePassageList = z.infer<typeof aiSourcePassageListSchema>;

// ───────────────────────────── Ingestion (service, appelée par le lot L4) ─────────────────────────────

/** Monographie (RSI M1) : PDF d'une version du dépôt documentaire. */
export const aiIngestMonographInputSchema = z
  .object({
    documentVersionId: uuidSchema,
    title: z.string().trim().min(1).max(500),
    language: aiLanguageSchema,
    licence: z.string().trim().min(1).max(200).default('internal'),
    url: z.string().url().optional(),
    /** Date de révision de la monographie (version RSI M1). */
    revisedOn: aiCalendarDateSchema.optional(),
  })
  .strict();
/** Entrée d'ingestion d'une monographie (le PDF est fourni à part, en octets). */
export type AiIngestMonographInput = z.input<typeof aiIngestMonographInputSchema>;

/** Résumé PubMed lu depuis M3 (titre et résumé seulement). */
export const aiIngestPubmedInputSchema = z.object({ m3ArticleId: uuidSchema }).strict();
/** Entrée d'ingestion d'un résumé PubMed. */
export type AiIngestPubmedInput = z.infer<typeof aiIngestPubmedInputSchema>;

/** Avis public de Santé Canada lu depuis M5. */
export const aiIngestNoticeInputSchema = z
  .object({ m5NoticeRef: aiM5NoticeRefSchema, licence: z.string().trim().min(1).max(200) })
  .strict();
/** Entrée d'ingestion d'un avis public. */
export type AiIngestNoticeInput = z.infer<typeof aiIngestNoticeInputSchema>;

/** Résultat d'une ingestion : `created` est faux si la source existait déjà (même empreinte). */
export const aiIngestResultSchema = z
  .object({
    document: aiSourceDocumentSchema,
    passageCount: z.number().int().min(0),
    created: z.boolean(),
  })
  .strict();
/** Résultat d'une ingestion. */
export type AiIngestResult = z.infer<typeof aiIngestResultSchema>;

// ───────────────────────────── Reconstruction ─────────────────────────────

/**
 * Reconstruit le texte d'un passage depuis le texte des pages (`pages[0]` = page 1). Sert au
 * serveur (contrôle d'intégrité) et à la visionneuse (surlignage).
 */
export function sliceSourceText(pages: readonly string[], loc: AiPassageLocation): string {
  const page = (n: number): string => {
    const text = pages[n - 1];
    if (text === undefined) throw new RangeError(`page ${n} absente`);
    return text;
  };
  if (loc.pageStart === loc.pageEnd) return page(loc.pageStart).slice(loc.charStart, loc.charEnd);
  const parts = [page(loc.pageStart).slice(loc.charStart)];
  for (let n = loc.pageStart + 1; n < loc.pageEnd; n += 1) parts.push(page(n));
  parts.push(page(loc.pageEnd).slice(0, loc.charEnd));
  return parts.join(AI_PAGE_JOIN);
}

// ───────────────────────────── Routes ─────────────────────────────

const BASE = '/api/v1/m2/ai';

/** Paramètres : identifiant de source. */
export const aiSourceDocumentParamsSchema = z.object({ documentId: uuidSchema }).strict();
/** Paramètres : identifiant de passage. */
export const aiSourcePassageParamsSchema = z.object({ passageId: uuidSchema }).strict();

/**
 * Chemin de la vue filigranée d'une copie M3 (`GET /api/v1/m3/copies/{id}/view`) : cible de la
 * redirection de `aiGetSourceFile` pour une source issue d'une copie M3.
 */
export function aiM3CopyViewPath(copyId: string): string {
  return `/api/v1/m3/copies/${encodeURIComponent(copyId)}/view`;
}

/** Routes de lecture des sources (OpenAPI). L'ingestion n'a pas de route publique (service). */
export const AI_SOURCE_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm2',
    method: 'get',
    path: `${BASE}/sources/{documentId}/passages`,
    operationId: 'aiListSourcePassages',
    summary: 'Passages d’une source, dans l’ordre (chemin de section, pages, décalages, texte)',
    access: AI_SOURCE_READ_PERMISSION,
    request: { params: aiSourceDocumentParamsSchema, query: pageRequestQuerySchema },
    responses: [{ status: 200, description: 'Succès', schema: aiSourcePassageListSchema }],
    tags: ['ai-sources'],
  },
  {
    module: 'm2',
    method: 'get',
    path: `${BASE}/passages/{passageId}`,
    operationId: 'aiGetSourcePassage',
    summary:
      'Passage, sa source et le texte des pages couvertes (surlignage, contrôle d’intégrité)',
    access: AI_SOURCE_READ_PERMISSION,
    request: { params: aiSourcePassageParamsSchema },
    responses: [{ status: 200, description: 'Succès', schema: aiSourcePassageDetailSchema }],
    tags: ['ai-sources'],
  },
  {
    module: 'm2',
    method: 'get',
    path: `${BASE}/sources/{documentId}/file`,
    operationId: 'aiGetSourceFile',
    summary:
      'PDF d’une source (monographie, article PMC en libre accès) ; copie M3 : redirection vers sa vue filigranée. Lecture auditée',
    access: AI_SOURCE_READ_PERMISSION,
    request: { params: aiSourceDocumentParamsSchema },
    responses: [
      { status: 200, description: 'PDF de la source', contentType: 'application/pdf' },
      { status: 303, description: 'Copie M3 : vue filigranée (`/api/v1/m3/copies/{id}/view`)' },
      { status: 404, description: 'Source inconnue ou sans PDF' },
    ],
    tags: ['ai-sources'],
  },
];
