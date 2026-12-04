/**
 * Injection d'un brouillon de l'assistant IA dans le document TipTap du RSA (IA-01 §5.3 point 5,
 * §7 ; lot L5). Fonction **pure** sur le JSON, appelée par le pipeline de rédaction (lot L4)
 * derrière son port `DraftSink`.
 *
 * - Chaque phrase acceptée par le vérificateur devient une **suggestion d'insertion** (marque
 *   `insertion` du suivi des modifications, auteur système « Assistant IA ») ; ses appels de
 *   citation portent la marque `citation` (passage, source, extrait, empreinte, libellé).
 * - Le texte est inséré dans la section dont le `sectionId` correspond, après l'emplacement
 *   narratif `narrative.<sectionId>` s'il existe, après le texte IA déjà accepté sinon, et à la
 *   fin de la section à défaut.
 * - **Idempotence** : une régénération retire d'abord les suggestions IA non résolues de la
 *   section, puis réinsère ; le texte déjà accepté (marque `insertion` retirée) reste.
 * - Le contenu humain et les champs fusionnés ne sont jamais modifiés ; seuls les libellés des
 *   appels d'articles sont renumérotés dans tout le document (ordre de première citation, annexe 7).
 * - Une suggestion non résolue bloque la mise en revue (`countSuggestions`, M0-24).
 *
 * @packageDocumentation
 */
import {
  aiSectionOutputSchema,
  type AiInputItem,
  type AiSectionOutput,
  type AiSourceType,
} from '@biovigil/contracts/ai';
import { messages, type Locale } from '@biovigil/i18n';
import type { JSONContent } from '@tiptap/core';
import type { SuggestionAttrs } from '../track-changes/index.js';
import { CITATION_MARK, citationLabel, type CitationAttrs } from '../core/citation.js';
import { getEditorSchema, validateEditorContent } from '../core/extensions.js';
import { renumberCitations } from './bibliography.js';
import { findSectionRange, someDescendant } from './sections.js';

/** Identifiant de l'auteur système des suggestions de l'assistant IA. */
export const AI_ASSISTANT_AUTHOR_ID = 'system:ai-assistant';

/** Auteur des suggestions (identifiant et nom affiché). */
export interface AiDraftAuthor {
  id: string;
  name: string;
}

/** Auteur système « Assistant IA » / « AI Assistant » (nom tiré de `@biovigil/i18n`). */
export function aiAssistantAuthor(locale: Locale): AiDraftAuthor {
  return { id: AI_ASSISTANT_AUTHOR_ID, name: messages[locale].m2.ai_draft.assistant_name };
}

/** Options de {@link applyAiDraft}. */
export interface ApplyAiDraftOptions {
  /** Langue du rapport (phrase « aucun cas », libellés des citations) ; `fr` par défaut. */
  language?: Locale;
  /** Horloge des suggestions (UTC) ; `new Date()` par défaut. */
  now?: () => Date;
  /** Identifiants des suggestions ; `crypto.randomUUID()` par défaut. */
  newId?: () => string;
}

/** Résultat de {@link applyAiDraft}. */
export interface ApplyAiDraftResult {
  doc: JSONContent;
  /** Suggestions insérées (une par phrase), dans l'ordre. */
  insertedSuggestionIds: string[];
  /** Suggestions IA non résolues retirées de la section avant réinsertion. */
  removedSuggestionIds: string[];
  /** Nombre de marques `citation` insérées. */
  citationCount: number;
}

/** Motif d'un refus d'injection. */
export type AiDraftInjectionErrorCode =
  | 'invalid_output'
  | 'section_mismatch'
  | 'section_not_found'
  | 'unknown_passage'
  | 'invalid_document';

/** Refus d'injection (aucun contenu du document dans le message). */
export class AiDraftInjectionError extends Error {
  constructor(
    readonly code: AiDraftInjectionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AiDraftInjectionError';
  }
}

const SOURCE_TYPE_OF_INPUT: Readonly<Record<AiInputItem['inputType'], AiSourceType>> = {
  pubmed_abstract: 'pubmed_abstract',
  pmc_oa_passage: 'pmc_oa_article',
  monograph_passage: 'monograph',
  hc_public_notice: 'hc_public_notice',
  snapshot_aggregate: 'snapshot_aggregate',
};

/** Attributs d'une marque `citation` pour un élément du paquet d'entrée et un extrait. */
export function citationAttrsFor(item: AiInputItem, quote: string, locale: Locale): CitationAttrs {
  const sourceType = SOURCE_TYPE_OF_INPUT[item.inputType];
  if (item.inputType === 'snapshot_aggregate') {
    return {
      passageId: null,
      sourceDocumentId: null,
      sourceType,
      quote,
      sha256: item.snapshotSha256,
      label: citationLabel({ sourceType }, locale),
    };
  }
  return {
    passageId: item.passageId,
    sourceDocumentId: item.sourceDocumentId,
    sourceType,
    quote,
    sha256: item.sha256,
    label: citationLabel({ sourceType, sectionPath: item.sectionPath }, locale),
  };
}

type JsonMark = NonNullable<JSONContent['marks']>[number];

function isAiInsertion(m: JsonMark, authorId: string): boolean {
  return m.type === 'insertion' && m.attrs?.['author'] === authorId;
}

/** Retire le texte des suggestions IA non résolues ; renvoie `null` si le nœud disparaît. */
function stripPending(
  node: JSONContent,
  authorId: string,
  removed: Set<string>,
): JSONContent | null {
  if (node.type === 'text') {
    const mark = node.marks?.find((m) => isAiInsertion(m, authorId));
    if (!mark) return node;
    removed.add(String(mark.attrs?.['id'] ?? ''));
    return null;
  }
  if (!node.content) return node;
  let changed = false;
  const content: JSONContent[] = [];
  for (const c of node.content) {
    const t = stripPending(c, authorId, removed);
    if (t !== c) changed = true;
    if (t) content.push(t);
  }
  if (!changed) return node;
  // Un bloc vidé par le retrait n'était fait que de texte IA non résolu : il disparaît aussi.
  if (content.length === 0) return null;
  return { ...node, content };
}

const hasCitation = (n: JSONContent) => (n.marks ?? []).some((m) => m.type === CITATION_MARK);

function isNarrativeSlot(n: JSONContent, sectionId: string): boolean {
  return n.type === 'mergeField' && n.attrs?.['key'] === `narrative.${sectionId}`;
}

/** Indice d'insertion dans les blocs de premier niveau (voir l'en-tête). */
function insertionIndex(blocks: readonly JSONContent[], start: number, end: number, id: string) {
  const inside = (from: number) => blocks.slice(from, end).map((b, i) => [from + i, b] as const);
  const slot = inside(start + 1).findLast(([, b]) =>
    someDescendant(b, (n) => isNarrativeSlot(n, id)),
  );
  if (slot) {
    let i = slot[0] + 1;
    // Texte IA déjà accepté (appels de citation conservés) : la régénération s'insère après.
    const isCited = (b: JSONContent | undefined) =>
      b !== undefined && someDescendant(b, hasCitation);
    while (i < end && isCited(blocks[i])) i += 1;
    return i;
  }
  const cited = inside(start + 1).findLast(([, b]) => someDescendant(b, hasCitation));
  if (cited) return cited[0] + 1;
  let i = end;
  while (i > start + 1 && blocks[i - 1]?.type === 'pageBreak') i -= 1;
  return i;
}

/** Sépare la ponctuation finale d'une phrase (l'appel se place avant le point). */
function splitFinalPunctuation(text: string): [string, string] {
  const m = /^([\s\S]*?)(\s*[.!?…]+["»”’)]*)\s*$/.exec(text.trim());
  return m ? [m[1] ?? '', (m[2] ?? '').trim()] : [text.trim(), ''];
}

/**
 * Insère la sortie validée d'une section en suggestions IA (voir l'en-tête).
 *
 * @param doc Document TipTap du rapport (non modifié : un nouveau document est renvoyé).
 * @param sectionId Section ciblée (`asr.6.5`…), égale à `validatedOutput.section`.
 * @param validatedOutput Sortie du modèle **après** le vérificateur (phrases rejetées retirées).
 * @param passages Éléments du paquet d'entrée (`P1…Pn`) auxquels renvoient les citations.
 * @param author Auteur système des suggestions ({@link aiAssistantAuthor}).
 */
export function applyAiDraft(
  doc: JSONContent,
  sectionId: string,
  validatedOutput: AiSectionOutput,
  passages: readonly AiInputItem[],
  author: AiDraftAuthor,
  options: ApplyAiDraftOptions = {},
): ApplyAiDraftResult {
  const output = aiSectionOutputSchema.safeParse(validatedOutput);
  if (!output.success) throw new AiDraftInjectionError('invalid_output', 'sortie IA invalide');
  if (output.data.section !== sectionId) {
    throw new AiDraftInjectionError('section_mismatch', `section ${output.data.section}`);
  }
  const locale = options.language ?? 'fr';
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? (() => globalThis.crypto.randomUUID());
  const byLabel = new Map(passages.map((p) => [p.label, p]));

  // 1. Retrait des suggestions IA non résolues de la section (régénération).
  const range = findSectionRange(doc, sectionId);
  if (!range) throw new AiDraftInjectionError('section_not_found', `section ${sectionId}`);
  const blocks = doc.content ?? [];
  const removed = new Set<string>();
  const kept: JSONContent[] = [];
  for (const block of blocks.slice(range.start + 1, range.end)) {
    const t = stripPending(block, author.id, removed);
    if (t) kept.push(t);
  }
  const cleaned = [...blocks.slice(0, range.start + 1), ...kept, ...blocks.slice(range.end)];
  const end = range.start + 1 + kept.length;

  // 2. Paragraphes de suggestions.
  const markOrder = Object.keys(getEditorSchema().marks);
  const sortMarks = (marks: JsonMark[]) =>
    marks.sort((a, b) => markOrder.indexOf(a.type) - markOrder.indexOf(b.type));
  const inserted: string[] = [];
  let citationCount = 0;
  const sentenceNodes = (
    text: string,
    citations: readonly { passage: string; quote: string }[],
    opts: { lead: string; template: boolean },
  ): JSONContent[] => {
    const id = newId();
    inserted.push(id);
    const attrs: SuggestionAttrs = {
      id,
      author: author.id,
      authorName: author.name,
      at: now().toISOString(),
    };
    const insertion: JsonMark = { type: 'insertion', attrs: { ...attrs } };
    const plain = (t: string): JSONContent => ({ type: 'text', text: t, marks: [insertion] });
    const [body, punctuation] = splitFinalPunctuation(text);
    const seen = new Set<string>();
    const calls: JSONContent[] = [];
    for (const c of citations) {
      const item = byLabel.get(c.passage);
      if (!item) throw new AiDraftInjectionError('unknown_passage', `passage ${c.passage}`);
      const key = `${c.passage}\u0000${c.quote}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cite = citationAttrsFor(item, c.quote, locale);
      citationCount += 1;
      calls.push({
        type: 'text',
        text: cite.label,
        marks: sortMarks([insertion, { type: CITATION_MARK, attrs: { ...cite } }]),
      });
    }
    const nodes: JSONContent[] = opts.lead ? [plain(opts.lead)] : [];
    if (calls.length > 0) {
      nodes.push(plain(`${body} `), ...calls);
      if (punctuation) nodes.push(plain(punctuation));
    } else if (opts.template) {
      nodes.push(plain(`${body}${punctuation}`));
    } else {
      // Phrase sans citation : marquée « à justifier » (IA-01 §0, principe 3).
      nodes.push(plain(`${body} ${messages[locale].m2.ai_draft.to_justify}${punctuation}`));
    }
    return mergeAdjacent(nodes);
  };

  const paragraphs: JSONContent[] = output.data.nothingToReport
    ? [
        {
          type: 'paragraph',
          content: sentenceNodes(messages[locale].m2.ai_draft.nothing_to_report, [], {
            lead: '',
            template: true,
          }),
        },
      ]
    : output.data.paragraphs.map((p) => ({
        type: 'paragraph',
        // L'espace qui sépare deux phrases appartient à la seconde suggestion.
        content: p.sentences.flatMap((s, i) =>
          sentenceNodes(s.text, s.citations, { lead: i > 0 ? ' ' : '', template: false }),
        ),
      }));

  // 3. Insertion, renumérotation des appels d'articles, contrôle du schéma.
  const at = insertionIndex(cleaned, range.start, end, sectionId);
  const next = renumberCitations(
    { ...doc, content: [...cleaned.slice(0, at), ...paragraphs, ...cleaned.slice(at)] },
    locale,
  );
  const valid = validateEditorContent(next);
  if (!valid.ok) throw new AiDraftInjectionError('invalid_document', valid.error);
  return {
    doc: next,
    insertedSuggestionIds: inserted,
    removedSuggestionIds: [...removed].filter(Boolean),
    citationCount,
  };
}

/** Fusionne deux textes voisins aux marques identiques (forme canonique de l'éditeur). */
function mergeAdjacent(nodes: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (
      n.type === 'text' &&
      last?.type === 'text' &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(n.marks ?? [])
    ) {
      out[out.length - 1] = { ...last, text: `${last.text ?? ''}${n.text ?? ''}` };
    } else out.push(n);
  }
  return out;
}
