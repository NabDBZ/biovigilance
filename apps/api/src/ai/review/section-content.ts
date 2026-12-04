/**
 * Lecture **déterministe** d'une section du brouillon TipTap du RSA pour la relecture et la QA
 * (IA-01 §7, lot L7) : corps de la section (sans son titre), empreinte stable, suggestions non
 * résolues, citations, marqueurs « [À JUSTIFIER] » et nombres non justifiés. Fonctions pures.
 *
 * L'empreinte neutralise le **texte** et le **libellé** des appels de citation : la renumérotation
 * de l'annexe 7 (`applyBibliography`) ne change donc pas l'empreinte d'une section relue, alors
 * que toute modification du texte, d'une citation (passage, extrait) ou d'une suggestion la change.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import {
  CITATION_MARK,
  findSectionRange,
  listCitations,
  type CitationAttrs,
} from '@biovigil/documents/editor/ai-draft';
import { messages } from '@biovigil/i18n';
import { addSupport, emptySupport, extractFacts, isSupported } from '../drafting/verifier/facts.js';

/** Nœud TipTap (JSON). */
export interface TiptapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: TiptapNode[];
}

/** Marques du suivi des modifications (M0-31). */
const SUGGESTION_MARKS = new Set(['insertion', 'deletion']);

/** Marqueurs « à justifier » de toutes les langues (L5 les insère dans la langue du rapport). */
export const TO_JUSTIFY_MARKERS: readonly string[] = [
  ...new Set([messages.fr.m2.ai_draft.to_justify, messages.en.m2.ai_draft.to_justify]),
];

/** JSON canonique (clés triées) : indépendant de l'ordre des clés après un passage par `jsonb`. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Corps d'une section (blocs après son titre) ; `null` si la section est absente du document. */
export function sectionBody(doc: TiptapNode, sectionId: string): TiptapNode[] | null {
  const range = findSectionRange(doc as never, sectionId);
  if (!range) return null;
  return (doc.content ?? []).slice(range.start + 1, range.end);
}

const hasCitation = (n: TiptapNode) => (n.marks ?? []).some((m) => m.type === CITATION_MARK);

/** Copie d'un nœud où le texte et le libellé des appels de citation sont neutralisés. */
function neutralize(node: TiptapNode): TiptapNode {
  let out: TiptapNode = node;
  if (node.type === 'text' && hasCitation(node)) {
    out = {
      ...node,
      text: '',
      marks: (node.marks ?? []).map((m) =>
        m.type === CITATION_MARK ? { ...m, attrs: { ...(m.attrs ?? {}), label: '' } } : m,
      ),
    };
  }
  return node.content ? { ...out, content: node.content.map(neutralize) } : out;
}

/** Empreinte du corps d'une section (appels de citation neutralisés) ; `null` si absente. */
export function sectionFingerprint(doc: TiptapNode, sectionId: string): string | null {
  const body = sectionBody(doc, sectionId);
  return body ? sha256(canonicalJson(body.map(neutralize))) : null;
}

/** Nombre de marques de suggestion (insertion, suppression) dans des nœuds. */
export function countSuggestions(nodes: readonly TiptapNode[]): number {
  let n = 0;
  const visit = (node: TiptapNode) => {
    n += (node.marks ?? []).filter((m) => SUGGESTION_MARKS.has(m.type)).length;
    for (const c of node.content ?? []) visit(c);
  };
  nodes.forEach(visit);
  return n;
}

/** Citations conformes de nœuds, dans l'ordre. */
export function citationsIn(nodes: readonly TiptapNode[]): CitationAttrs[] {
  return listCitations({ type: 'doc', content: nodes as never }).map((c) => c.attrs);
}

/**
 * Texte lisible des nœuds, un bloc par ligne : appels de citation et suppressions proposées
 * exclus (ils ne font pas partie du texte qui sera signé).
 */
export function plainText(nodes: readonly TiptapNode[]): string {
  const lines: string[] = [];
  const inline = (node: TiptapNode): string => {
    if (node.type === 'text') {
      const marks = node.marks ?? [];
      if (marks.some((m) => m.type === CITATION_MARK || m.type === 'deletion')) return ' ';
      return node.text ?? '';
    }
    if (node.type === 'hardBreak') return ' ';
    return (node.content ?? []).map(inline).join('');
  };
  const block = (node: TiptapNode) => {
    const kids = node.content ?? [];
    if (kids.length > 0 && kids.every((k) => k.type !== 'text' && k.type !== 'hardBreak')) {
      kids.forEach(block);
      return;
    }
    lines.push(inline(node));
  };
  nodes.forEach(block);
  return lines.join('\n');
}

/** Marqueurs « [À JUSTIFIER] » restants. */
export function countToJustify(nodes: readonly TiptapNode[]): number {
  const text = plainText(nodes);
  return TO_JUSTIFY_MARKERS.reduce((n, m) => n + text.split(m).length - 1, 0);
}

/**
 * Nombres, dates et doses du texte qui ne figurent ni dans les agrégats de l'instantané ni dans
 * les passages cités (même règle que le vérificateur de L4) ; tels qu'écrits, sans doublon.
 */
export function unsupportedFigures(
  nodes: readonly TiptapNode[],
  supportTexts: readonly string[],
): string[] {
  const support = emptySupport();
  for (const t of supportTexts) addSupport(support, t);
  const text = TO_JUSTIFY_MARKERS.reduce((t, m) => t.split(m).join(' '), plainText(nodes));
  const out = new Set<string>();
  for (const f of extractFacts(text)) if (!isSupported(f, support)) out.add(f.raw);
  return [...out];
}
