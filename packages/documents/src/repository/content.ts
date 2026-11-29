/**
 * Contenu d'une version : validation du JSON TipTap, document vide, texte indexable, forme
 * canonique (JCS, RFC 8785) et SHA-256.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { BiovigilError, type JsonValue } from '@biovigil/contracts';
import { validateEditorContent } from '../editor/core/extensions.js';
import type { MergeSnapshot } from '../render/docx/merge-values.js';
import { tiptapDocSchema, type TiptapDoc, type TiptapNode } from '../render/docx/tiptap-json.js';

/** Document TipTap vide. */
export function blankDocument(): TiptapDoc {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

/**
 * Valide un JSON TipTap : forme lue par le rendu, puis schéma ProseMirror de l'éditeur M0 (types
 * de nœuds et de marques, contenus permis) ; `VALIDATION` sinon (sans renvoyer le contenu).
 */
export function parseTiptapContent(content: unknown): TiptapDoc {
  const parsed = tiptapDocSchema.safeParse(content);
  if (!parsed.success) {
    throw new BiovigilError('VALIDATION', 'core.documents.errors.invalidContent', {
      issues: parsed.error.issues.length,
    });
  }
  if (!validateEditorContent(parsed.data).ok) {
    throw new BiovigilError('VALIDATION', 'core.documents.errors.invalidContent', { issues: 1 });
  }
  return parsed.data;
}

/** Marques de suivi des modifications (M0-31) : une suggestion non résolue bloque la revue. */
export const SUGGESTION_MARK_TYPES = ['insertion', 'deletion'] as const;

/** Nombre de suggestions (marques `insertion`/`deletion`) encore présentes. */
export function countSuggestions(node: TiptapNode | undefined): number {
  if (!node) return 0;
  const own = (node.marks ?? []).filter((m) =>
    (SUGGESTION_MARK_TYPES as readonly string[]).includes(m.type),
  ).length;
  return own + (node.content ?? []).reduce((n, child) => n + countSuggestions(child), 0);
}

const BLOCKS_WITH_BREAK = new Set(['paragraph', 'heading', 'listItem', 'tableRow', 'codeBlock']);

/**
 * Texte brut d'un document (index de recherche) : champs fusionnés remplacés par leur valeur
 * figée si elle existe, sinon par leur clé.
 */
export function plainText(doc: TiptapNode | undefined, snapshot?: MergeSnapshot): string {
  const out: string[] = [];
  const visit = (n: TiptapNode) => {
    if (n.type === 'text' && typeof n.text === 'string') out.push(n.text);
    else if (n.type === 'hardBreak') out.push('\n');
    else if (n.type === 'mergeField') {
      const key = typeof n.attrs?.['key'] === 'string' ? n.attrs['key'] : '';
      const value = snapshot?.[key]?.value;
      out.push(typeof value === 'string' && value ? value : `[${key}]`);
    }
    for (const c of n.content ?? []) visit(c);
    if (BLOCKS_WITH_BREAK.has(n.type)) out.push('\n');
    else if (n.type === 'tableCell' || n.type === 'tableHeader') out.push(' ');
  };
  if (doc) visit(doc);
  return out
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Forme canonique JCS (RFC 8785) d'une valeur JSON. */
export function canonicalJson(value: JsonValue | undefined): string {
  if (value === undefined || value === null) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('nombre non fini');
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}
