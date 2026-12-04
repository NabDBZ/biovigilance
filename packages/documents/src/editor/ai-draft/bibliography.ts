/**
 * Annexe 7 du RSA : bibliographie **au format Vancouver** générée à partir des citations du
 * document (IA-01 §2, §5.3 point 5 ; lot L5). Fonctions **déterministes** : jamais l'IA.
 *
 * - Seules les citations d'articles (`pubmed_abstract`, `pmc_oa_article`) sont numérotées, dans
 *   l'ordre de **première citation** de leur source (hors annexe 7 elle-même).
 * - Les appels `[n]` du texte suivent cette numérotation ({@link renumberCitations}) ; le rendu
 *   DOCX/PDF recalcule la même numérotation ({@link citationNumbering}).
 * - Métadonnées : celles de la source (titre, auteurs, revue, date, volume, numéro, pages, PMID,
 *   DOI), enregistrées à l'ingestion depuis l'article M3 (`AiSourceDocument.bibliographic`) ; les
 *   champs absents sont omis de la référence et signalés dans `missing` (dégradation propre) ; une
 *   source inconnue reçoit le marqueur « à justifier », qui bloque le contrôle qualité.
 *
 * @packageDocumentation
 */
import type { AiSourceDocument, AiSourceType } from '@biovigil/contracts/ai';
import { messages, type Locale } from '@biovigil/i18n';
import type { JSONContent } from '@tiptap/core';
import {
  CITATION_MARK,
  citationAttrsSchema,
  citationLabel,
  isBibliographicSourceType,
} from '../core/citation.js';
import { findSectionRange, type SectionRange } from './sections.js';

/** Section de la bibliographie dans le gabarit `TPL-M2-ASR-HC`. */
export const BIBLIOGRAPHY_SECTION_ID = 'asr.appendix.7';

/** Nombre d'auteurs cités avant « et al. » (règle Vancouver / NLM). */
export const VANCOUVER_MAX_AUTHORS = 6;

/** Métadonnées bibliographiques d'une source citée. */
export interface BibliographicSource {
  /** `AiSourceDocument.id` (attribut `sourceDocumentId` des citations). */
  id: string;
  type: AiSourceType;
  title: string;
  /** Auteurs au format NLM (`Nom AB`), dans l'ordre de l'article. */
  authors?: readonly string[];
  /** Abréviation NLM de la revue. */
  journal?: string;
  /** Date de publication : `AAAA`, `AAAA-MM` ou `AAAA-MM-JJ`. */
  publishedOn?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  pmid?: string;
  doi?: string;
}

/** Champ bibliographique absent (clés `m2.ai_draft.bibliography.missing.*`). */
export type BibliographicField = 'title' | 'authors' | 'journal' | 'published_on' | 'identifier';

/**
 * Métadonnées d'une source enregistrée : titre, identifiants et, depuis l'intégration de la
 * demande L5, `bibliographic` (auteurs NLM, revue, date, volume, numéro, pages, lus dans l'article
 * M3 d'origine). `extra` complète ou remplace ces valeurs.
 */
export function bibliographicSourceFromAiSource(
  source: Pick<AiSourceDocument, 'id' | 'type' | 'title' | 'origin'> &
    Partial<Pick<AiSourceDocument, 'bibliographic'>>,
  extra: Partial<Omit<BibliographicSource, 'id' | 'type'>> = {},
): BibliographicSource {
  const b = source.bibliographic;
  return {
    id: source.id,
    type: source.type,
    title: source.title,
    ...(b && b.authors.length > 0 ? { authors: b.authors } : {}),
    ...(b?.journal ? { journal: b.journal } : {}),
    ...(b?.publishedOn ? { publishedOn: b.publishedOn } : {}),
    ...(b?.volume ? { volume: b.volume } : {}),
    ...(b?.issue ? { issue: b.issue } : {}),
    ...(b?.pages ? { pages: b.pages } : {}),
    ...(source.origin.pmid ? { pmid: source.origin.pmid } : {}),
    ...(source.origin.doi ? { doi: source.origin.doi } : {}),
    ...extra,
  };
}

// ───────────────────────────── Numérotation ─────────────────────────────

function blocksOutside(doc: JSONContent, range: SectionRange | null): JSONContent[] {
  const blocks = doc.content ?? [];
  if (!range) return blocks;
  return blocks.filter((_, i) => i < range.start || i >= range.end);
}

/**
 * Numéro de chaque source d'article citée (`sourceDocumentId` → `n`), dans l'ordre de première
 * citation, hors annexe 7.
 */
export function citationNumbering(doc: JSONContent | undefined): Map<string, number> {
  const numbers = new Map<string, number>();
  if (!doc) return numbers;
  const visit = (n: JSONContent) => {
    for (const m of n.marks ?? []) {
      if (m.type !== CITATION_MARK) continue;
      const parsed = citationAttrsSchema.safeParse(m.attrs ?? {});
      if (!parsed.success || !isBibliographicSourceType(parsed.data.sourceType)) continue;
      const id = parsed.data.sourceDocumentId;
      if (id && !numbers.has(id)) numbers.set(id, numbers.size + 1);
    }
    for (const c of n.content ?? []) visit(c);
  };
  for (const b of blocksOutside(doc, findSectionRange(doc, BIBLIOGRAPHY_SECTION_ID))) visit(b);
  return numbers;
}

/**
 * Renumérote les appels d'articles (`label` et texte de l'appel, `[n]`) selon
 * {@link citationNumbering}. Les autres citations et tout le reste du document sont inchangés.
 */
export function renumberCitations(doc: JSONContent, locale: Locale): JSONContent {
  const numbers = citationNumbering(doc);
  const visit = (n: JSONContent): JSONContent => {
    const mark = n.marks?.find((m) => m.type === CITATION_MARK);
    if (n.type === 'text' && mark) {
      const parsed = citationAttrsSchema.safeParse(mark.attrs ?? {});
      const id = parsed.success ? parsed.data.sourceDocumentId : null;
      const number = id ? numbers.get(id) : undefined;
      if (parsed.success && number !== undefined) {
        const label = citationLabel({ sourceType: parsed.data.sourceType, number }, locale);
        if (label === n.text && label === parsed.data.label) return n;
        return {
          ...n,
          text: label,
          marks: (n.marks ?? []).map((m) =>
            m === mark ? { ...m, attrs: { ...m.attrs, label } } : m,
          ),
        };
      }
      return n;
    }
    const before = n.content;
    if (!before) return n;
    const content = before.map(visit);
    return content.every((c, i) => c === before[i]) ? n : { ...n, content };
  };
  return visit(doc);
}

// ───────────────────────────── Format Vancouver ─────────────────────────────

/** Abréviations des mois selon la NLM (format bibliographique, indépendant de la langue). */
const NLM_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function vancouverDate(value: string | undefined): string | null {
  const m = value ? /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value.trim()) : null;
  if (!m) return null;
  const [, year, month, day] = m;
  const mon = month ? NLM_MONTHS[Number(month) - 1] : undefined;
  return [year, mon, mon && day ? String(Number(day)) : undefined].filter(Boolean).join(' ');
}

function sentence(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return /[.?!]$/.test(t) ? t : `${t}.`;
}

/** Référence Vancouver d'une source et champs absents. */
export function formatVancouver(source: BibliographicSource): {
  text: string;
  missing: BibliographicField[];
} {
  const missing: BibliographicField[] = [];
  const parts: string[] = [];
  const authors = (source.authors ?? []).map((a) => a.trim()).filter(Boolean);
  if (authors.length === 0) missing.push('authors');
  else {
    const shown = authors.slice(0, VANCOUVER_MAX_AUTHORS).join(', ');
    parts.push(sentence(authors.length > VANCOUVER_MAX_AUTHORS ? `${shown}, et al` : shown));
  }
  if (source.title.trim()) parts.push(sentence(source.title));
  else missing.push('title');
  const journal = source.journal?.trim();
  if (journal) parts.push(sentence(journal));
  else missing.push('journal');
  const date = vancouverDate(source.publishedOn);
  if (!date) missing.push('published_on');
  const volume = source.volume?.trim();
  const issue = source.issue?.trim();
  const pages = source.pages?.trim();
  const locator =
    (volume ?? '') + (issue ? `(${issue})` : '') + (pages && (volume || issue) ? `:${pages}` : '');
  const tail = [date, locator].filter(Boolean).join(';');
  if (tail) parts.push(sentence(tail));
  if (source.doi) parts.push(`doi:${source.doi}`);
  if (source.pmid) parts.push(`PMID: ${source.pmid}.`);
  if (!source.doi && !source.pmid) missing.push('identifier');
  return { text: parts.join(' '), missing };
}

// ───────────────────────────── Bibliographie ─────────────────────────────

/** Entrée de la bibliographie. */
export interface BibliographyEntry {
  number: number;
  sourceDocumentId: string;
  /** Référence au format Vancouver (ou marqueur « à justifier » si la source est inconnue). */
  text: string;
  /** Champs absents de la référence (vide si complète). */
  missing: BibliographicField[];
}

/** Bibliographie d'un document : une entrée par source d'article citée, dans l'ordre. */
export function buildBibliography(
  doc: JSONContent,
  sources: readonly BibliographicSource[],
  locale: Locale,
): BibliographyEntry[] {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const marker = messages[locale].m2.ai_draft.to_justify;
  return [...citationNumbering(doc)].map(([sourceDocumentId, number]) => {
    const source = byId.get(sourceDocumentId);
    if (!source) {
      return {
        number,
        sourceDocumentId,
        text: marker,
        missing: ['title', 'authors', 'journal', 'published_on', 'identifier'],
      };
    }
    return { number, sourceDocumentId, ...formatVancouver(source) };
  });
}

/** Résultat de {@link applyBibliography}. */
export interface ApplyBibliographyResult {
  doc: JSONContent;
  entries: BibliographyEntry[];
  /** Faux si le document n'a pas de section `asr.appendix.7` (rien n'est écrit). */
  applied: boolean;
}

/**
 * Renumérote les appels puis réécrit le corps de l'annexe 7 (section `asr.appendix.7`) : liste
 * numérotée des références, ou « SANS OBJET » / « NOT APPLICABLE » s'il n'y en a aucune. Le titre
 * de la section est conservé ; le reste du document n'est pas modifié. À rappeler après chaque
 * injection ou résolution de suggestions, et avant la mise en revue.
 */
export function applyBibliography(
  doc: JSONContent,
  sources: readonly BibliographicSource[],
  locale: Locale,
): ApplyBibliographyResult {
  const renumbered = renumberCitations(doc, locale);
  const entries = buildBibliography(renumbered, sources, locale);
  const range = findSectionRange(renumbered, BIBLIOGRAPHY_SECTION_ID);
  if (!range) return { doc: renumbered, entries, applied: false };
  const blocks = renumbered.content ?? [];
  let end = range.end;
  while (end > range.start + 1 && blocks[end - 1]?.type === 'pageBreak') end -= 1;
  const paragraph = (text: string): JSONContent => ({
    type: 'paragraph',
    content: [{ type: 'text', text }],
  });
  const body: JSONContent[] =
    entries.length === 0
      ? [paragraph(messages[locale].m2.ai_draft.bibliography.none)]
      : [
          {
            type: 'orderedList',
            attrs: { start: 1 },
            content: entries.map((e) => ({ type: 'listItem', content: [paragraph(e.text)] })),
          },
        ];
  return {
    doc: {
      ...renumbered,
      content: [...blocks.slice(0, range.start + 1), ...body, ...blocks.slice(end)],
    },
    entries,
    applied: true,
  };
}
