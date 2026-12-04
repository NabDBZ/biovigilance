/**
 * Logique pure de la visionneuse de sources et du panneau Sources (IA-01 §6, lot L6) :
 * groupement des citations, fil de section, contrôle d'intégrité et calcul du surlignage à partir
 * des décalages enregistrés (règle `page-text-v1` de `@biovigil/contracts/ai`).
 *
 * Aucun React ici : tout est testé unitairement (`apps/web/tests/unit/ai-sources-model.test.ts`).
 *
 * @packageDocumentation
 */
import {
  sliceSourceText,
  type AiPassageLocation,
  type AiSourceDocument,
  type AiSourcePassageDetail,
  type AiSourceType,
} from '@biovigil/contracts/ai';
import type { CitationAttrs, CitationOccurrence } from '@biovigil/documents/editor';

// ───────────────────────────── Groupement du panneau ─────────────────────────────

/** Groupes du panneau Sources, dans l'ordre d'affichage (IA-01 §6). */
export const SOURCE_GROUPS = ['literature', 'monograph', 'health_canada', 'internal'] as const;
/** Groupe du panneau Sources. */
export type SourceGroupKey = (typeof SOURCE_GROUPS)[number];

const GROUP_OF_TYPE: Readonly<Record<AiSourceType, SourceGroupKey>> = {
  pubmed_abstract: 'literature',
  pmc_oa_article: 'literature',
  monograph: 'monograph',
  hc_public_notice: 'health_canada',
  snapshot_aggregate: 'internal',
};

/** Groupe d'un type de source. */
export function groupOfSourceType(type: AiSourceType): SourceGroupKey {
  return GROUP_OF_TYPE[type];
}

/** Une citation distincte d'une source (même passage, même extrait) et ses occurrences. */
export interface CitedPassage {
  attrs: CitationAttrs;
  /** Nombre d'appels identiques dans le document. */
  occurrences: number;
}

/** Une source citée et ses citations. */
export interface CitedSource {
  /** Clé stable : identifiant de la source, ou `snapshot:<empreinte>` pour un agrégat. */
  key: string;
  sourceType: AiSourceType;
  sourceDocumentId: string | null;
  /** Empreinte de l'instantané (agrégats seulement). */
  snapshotSha256: string | null;
  /** Premier passage cité (sert à lire le titre de la source). */
  firstPassageId: string | null;
  citations: CitedPassage[];
  /** Nombre total d'appels de citation vers cette source. */
  count: number;
}

/** Un groupe du panneau Sources. */
export interface CitedSourceGroup {
  group: SourceGroupKey;
  sources: CitedSource[];
  count: number;
}

/** Clé de la source d'une citation. */
export function sourceKeyOf(attrs: CitationAttrs): string {
  return attrs.sourceDocumentId ?? `snapshot:${attrs.sha256}`;
}

/**
 * Regroupe les citations d'un document par groupe puis par source, dans l'ordre de première
 * apparition. Les groupes vides sont omis ; l'ordre des groupes est {@link SOURCE_GROUPS}.
 */
export function groupCitations(citations: readonly CitationOccurrence[]): CitedSourceGroup[] {
  const sources = new Map<string, CitedSource>();
  const passages = new Map<string, CitedPassage>();
  for (const { attrs } of citations) {
    const key = sourceKeyOf(attrs);
    let source = sources.get(key);
    if (!source) {
      source = {
        key,
        sourceType: attrs.sourceType,
        sourceDocumentId: attrs.sourceDocumentId,
        snapshotSha256: attrs.sourceType === 'snapshot_aggregate' ? attrs.sha256 : null,
        firstPassageId: attrs.passageId,
        citations: [],
        count: 0,
      };
      sources.set(key, source);
    }
    source.count += 1;
    const passageKey = `${key}\u0000${attrs.passageId ?? ''}\u0000${attrs.quote}`;
    const existing = passages.get(passageKey);
    if (existing) {
      existing.occurrences += 1;
    } else {
      const cited: CitedPassage = { attrs, occurrences: 1 };
      passages.set(passageKey, cited);
      source.citations.push(cited);
    }
  }
  return SOURCE_GROUPS.map((group) => {
    const list = [...sources.values()].filter((s) => groupOfSourceType(s.sourceType) === group);
    return { group, sources: list, count: list.reduce((n, s) => n + s.count, 0) };
  }).filter((g) => g.sources.length > 0);
}

/** Abrège une empreinte pour l'affichage (`a1b2c3d4…`). */
export function shortHash(sha256: string, length = 12): string {
  return sha256.length > length ? `${sha256.slice(0, length)}…` : sha256;
}

/** Abrège un extrait pour une liste (sans couper au milieu d'un mot si possible). */
export function excerpt(text: string, max = 140): string {
  const flat = normalizeSpaces(text);
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${space > max * 0.6 ? cut.slice(0, space) : cut}…`;
}

// ───────────────────────────── Fil de section ─────────────────────────────

const MINOR_WORDS_EN = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);
const ROMAN = /^[IVXLCDM]+$/;

/**
 * Remet en casse lisible un titre de section en capitales (`WARNINGS AND PRECAUTIONS` →
 * `Warnings and Precautions` ; en français, casse de phrase). Un titre déjà en casse mixte est
 * conservé tel quel. Les chiffres romains restent en capitales (`PART I` → `Part I`).
 */
export function humanizeSection(segment: string, language: string): string {
  const s = segment.trim();
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (!letters || letters !== letters.toUpperCase()) return s;
  const french = language.toLowerCase().startsWith('fr');
  return s
    .split(/(\s+)/)
    .map((word, i) => {
      if (/^\s+$/.test(word) || !word) return word;
      if (ROMAN.test(word) && i > 0) return word;
      const lower = word.toLocaleLowerCase(language);
      if (i === 0) return lower.charAt(0).toLocaleUpperCase(language) + lower.slice(1);
      if (french || MINOR_WORDS_EN.has(lower)) return lower;
      return lower.charAt(0).toLocaleUpperCase(language) + lower.slice(1);
    })
    .join('');
}

const REVISION_IN_TITLE =
  /\s*[([]?\s*(?:r[ée]v(?:\.|ision|is[ée]e?)?|rev(?:\.|ision|ised)?)?\s*:?\s*(\d{4}-\d{2}-\d{2})\s*[)\]]?\s*$/iu;

/**
 * Sépare la date de révision du titre d'une monographie quand elle y figure en fin de titre
 * (`Velquorastat (rév. 2026-03-18)` → titre `Velquorastat`, date `2026-03-18`). Repli de
 * {@link buildSectionTrail} quand l'API ne fournit pas `revisedOn` (sources antérieures).
 */
export function splitRevision(title: string): { title: string; revisedOn: string | null } {
  const m = REVISION_IN_TITLE.exec(title);
  if (!m?.[1] || m.index === 0) return { title: title.trim(), revisedOn: null };
  return { title: title.slice(0, m.index).trim(), revisedOn: m[1] };
}

/** Racine du fil : clé i18n `m2.ai_draft.sources.viewer.trail.<key>` et paramètres. */
export interface TrailRoot {
  key: AiSourceType | 'monograph_rev';
  params: { title: string; date?: string };
}

/** Fil de section d'un passage (IA-01 §6). */
export interface SectionTrail {
  root: TrailRoot;
  /** Rubriques lisibles du chemin de section. */
  sections: string[];
  /** Pages couvertes. */
  pageStart: number;
  pageEnd: number;
}

/**
 * Construit le fil de section d'un passage depuis `sectionPath` et les métadonnées de la source.
 * Monographie : date de révision fournie par l'API (`revisedOn`), sinon lue en fin de titre ; une
 * date en fin de titre identique à `revisedOn` est retirée du titre (pas de doublon).
 */
export function buildSectionTrail(
  document: Pick<AiSourceDocument, 'type' | 'title' | 'language' | 'origin' | 'revisedOn'>,
  passage: { sectionPath: readonly string[]; pageStart: number; pageEnd: number },
): SectionTrail {
  let root: TrailRoot;
  if (document.type === 'monograph') {
    const parsed = splitRevision(document.title);
    const revisedOn = document.revisedOn ?? parsed.revisedOn;
    const title =
      !document.revisedOn || parsed.revisedOn === document.revisedOn
        ? parsed.title
        : document.title.trim();
    root = revisedOn
      ? { key: 'monograph_rev', params: { title, date: revisedOn } }
      : { key: 'monograph', params: { title } };
  } else {
    root = { key: document.type, params: { title: document.title.trim() } };
  }
  return {
    root,
    sections: passage.sectionPath.map((s) => humanizeSection(s, document.language)),
    pageStart: passage.pageStart,
    pageEnd: passage.pageEnd,
  };
}

/** Fil sous forme de texte (`A › B › C · p. 9`) à partir des libellés déjà traduits. */
export function formatTrail(rootLabel: string, sections: readonly string[], pageLabel: string) {
  return `${[rootLabel, ...sections].join(' › ')} · ${pageLabel}`;
}

// ───────────────────────────── Surlignage ─────────────────────────────

/** Portion `[start, end)` d'un texte. */
export interface TextRange {
  start: number;
  end: number;
}

/**
 * Portion surlignée dans le texte de la page `pageNumber` (décalages `page-text-v1`), ou `null`
 * si la page n'est pas couverte par le passage.
 */
export function pageHighlightRange(
  loc: AiPassageLocation,
  pageNumber: number,
  pageLength: number,
): TextRange | null {
  if (pageNumber < loc.pageStart || pageNumber > loc.pageEnd) return null;
  const start = pageNumber === loc.pageStart ? loc.charStart : 0;
  const end = pageNumber === loc.pageEnd ? loc.charEnd : pageLength;
  const s = Math.max(0, Math.min(start, pageLength));
  const e = Math.max(s, Math.min(end, pageLength));
  return e > s ? { start: s, end: e } : null;
}

/** Élément de la couche texte de pdf.js (`page.getTextContent().items`, hors contenu balisé). */
export interface TextItemLike {
  str: string;
  hasEOL?: boolean;
}

/** Vrai pour un élément texte (les éléments de contenu balisé n'ont pas de `str`). */
export function isTextItem(item: unknown): item is TextItemLike {
  return (
    typeof item === 'object' && item !== null && typeof (item as TextItemLike).str === 'string'
  );
}

/** Texte d'une page selon la règle `page-text-v1` (identique à l'extraction côté serveur). */
export function buildPageText(items: readonly TextItemLike[]): string {
  let text = '';
  for (const item of items) text += item.hasEOL ? `${item.str}\n` : item.str;
  return text;
}

/** Portion surlignée dans un élément de la couche texte (indices dans `item.str`). */
export interface ItemRange extends TextRange {
  /** Rang de l'élément (= rang du `div` dans `TextLayer.textDivs`). */
  index: number;
}

/**
 * Convertit une portion du texte de la page en portions par élément de la couche texte. Le saut
 * de ligne ajouté après un élément `hasEOL` n'appartient à aucun élément : il n'est pas surligné.
 */
export function mapRangeToItems(items: readonly TextItemLike[], range: TextRange): ItemRange[] {
  const out: ItemRange[] = [];
  let offset = 0;
  items.forEach((item, index) => {
    const from = offset;
    const to = offset + item.str.length;
    const start = Math.max(range.start, from);
    const end = Math.min(range.end, to);
    if (end > start) out.push({ index, start: start - from, end: end - from });
    offset = to + (item.hasEOL ? 1 : 0);
  });
  return out;
}

/** Découpe un texte en trois morceaux autour d'une portion surlignée. */
export function splitHighlight(
  text: string,
  range: TextRange | null,
): { before: string; marked: string; after: string } {
  if (!range) return { before: text, marked: '', after: '' };
  return {
    before: text.slice(0, range.start),
    marked: text.slice(range.start, range.end),
    after: text.slice(range.end),
  };
}

// ───────────────────────────── Intégrité ─────────────────────────────

/** Normalise les espaces (règle du vérificateur de L4 : extrait mot pour mot après normalisation). */
export function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Vrai si l'extrait cité figure mot pour mot (après normalisation des espaces) dans le passage. */
export function quoteMatches(quote: string, passageText: string): boolean {
  const q = normalizeSpaces(quote);
  return q.length > 0 && normalizeSpaces(passageText).includes(q);
}

/** Empreinte SHA-256 (hexadécimal) d'un texte UTF-8, par l'API Web Crypto. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Reconstruit le passage depuis les pages du détail (`pages` ne couvre que `pageStart…pageEnd`). */
export function rebuildPassage(detail: Pick<AiSourcePassageDetail, 'pages' | 'passage'>): string {
  const pages: string[] = [];
  for (const p of detail.pages) pages[p.pageNumber - 1] = p.text;
  return sliceSourceText(pages, detail.passage);
}

/** Résultat du contrôle d'intégrité d'une citation. */
export interface IntegrityResult {
  /** `verified` : « Extrait vérifié » ; `modified` : « Source modifiée depuis la rédaction ». */
  status: 'verified' | 'modified';
  /** L'empreinte recalculée du passage reconstruit égale celle de la citation. */
  hashMatches: boolean;
  /** Le passage se reconstruit à l'identique depuis le texte des pages. */
  rebuiltMatches: boolean;
  /** Le serveur confirme l'intégrité (pages et passage). */
  serverOk: boolean;
  /** L'extrait cité figure mot pour mot dans le passage. */
  quoteFound: boolean;
}

/**
 * Contrôle d'intégrité côté visionneuse : reconstruit le passage depuis les pages
 * ({@link sliceSourceText}), recalcule son empreinte et la compare à celle portée par la citation
 * (empreinte au moment de la rédaction) ; vérifie aussi l'extrait cité.
 */
export async function checkCitationIntegrity(
  citation: Pick<CitationAttrs, 'sha256' | 'quote'>,
  detail: AiSourcePassageDetail,
  digest: (text: string) => Promise<string> = sha256Hex,
): Promise<IntegrityResult> {
  let rebuilt: string | null;
  try {
    rebuilt = rebuildPassage(detail);
  } catch {
    rebuilt = null;
  }
  const rebuiltMatches = rebuilt !== null && rebuilt === detail.passage.text;
  const hashMatches = rebuilt !== null && (await digest(rebuilt)) === citation.sha256;
  const quoteFound = quoteMatches(citation.quote, detail.passage.text);
  const serverOk = detail.integrityOk;
  return {
    status: hashMatches && rebuiltMatches && serverOk ? 'verified' : 'modified',
    hashMatches,
    rebuiltMatches,
    serverOk,
    quoteFound,
  };
}

// ───────────────────────────── Données internes ─────────────────────────────

/**
 * Nom et valeur d'un agrégat à partir de l'extrait cité (`nom: valeur`, `aiInputItemText` de
 * `@biovigil/contracts/ai`). Un extrait partiel ne porte que la valeur.
 */
export function parseAggregateQuote(quote: string): { name: string | null; value: string } {
  const m = /^([a-z][a-z0-9_.]{0,99}):\s?([\s\S]+)$/.exec(quote.trim());
  return m?.[1] && m[2] ? { name: m[1], value: m[2] } : { name: null, value: quote.trim() };
}

// ───────────────────────────── Type d'affichage ─────────────────────────────

/** Mode d'affichage du contenu dans la visionneuse. */
export type ViewerMode = 'pdf' | 'abstract' | 'notice' | 'data' | 'text';

/** Vrai si la source a été extraite d'un PDF (pdf.js), donc affichable comme PDF. */
export function isPdfSource(document: Pick<AiSourceDocument, 'extractor' | 'type'>): boolean {
  return document.type !== 'snapshot_aggregate' && /^pdfjs-dist@/.test(document.extractor.trim());
}

/** Mode d'affichage d'une source. */
export function viewerModeOf(document: Pick<AiSourceDocument, 'extractor' | 'type'>): ViewerMode {
  if (document.type === 'snapshot_aggregate') return 'data';
  if (isPdfSource(document)) return 'pdf';
  if (document.type === 'pubmed_abstract') return 'abstract';
  if (document.type === 'hc_public_notice') return 'notice';
  return 'text';
}
