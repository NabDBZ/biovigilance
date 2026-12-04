/**
 * Contenu d'une version : validation du JSON TipTap, document vide, texte indexable, forme
 * canonique (JCS, RFC 8785) et SHA-256.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { BiovigilError, type JsonValue } from '@biovigil/contracts';
import { listCitations } from '../editor/core/citation.js';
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

/** Passage enregistré tel que lu pour contrôler une citation (`ai_source_passage`, lot L3). */
export interface CitedPassageRecord {
  id: string;
  documentId: string;
  sha256: string;
}

/** Lecture des passages cités (par identifiant). */
export type CitedPassageLookup = (ids: readonly string[]) => Promise<readonly CitedPassageRecord[]>;

/**
 * Contrôle serveur des marques `citation` (IA-01 lot L5) : chaque passage cité existe, appartient
 * à la source indiquée et son empreinte concorde ; `VALIDATION` (`invalidCitation`) sinon. La
 * forme des attributs est déjà vérifiée par {@link parseTiptapContent}.
 */
export async function verifyCitationPassages(
  doc: TiptapNode,
  lookup: CitedPassageLookup,
): Promise<void> {
  const citations = listCitations(doc as never).flatMap((c) =>
    c.attrs.passageId === null ? [] : [{ ...c.attrs, passageId: c.attrs.passageId }],
  );
  if (citations.length === 0) return;
  const ids = [...new Set(citations.map((c) => c.passageId))];
  const found = new Map((await lookup(ids)).map((p) => [p.id, p]));
  const invalid = citations.filter((c) => {
    const p = found.get(c.passageId);
    return !p || p.sha256 !== c.sha256 || p.documentId !== c.sourceDocumentId;
  }).length;
  if (invalid > 0) {
    throw new BiovigilError('VALIDATION', 'core.documents.errors.invalidCitation', {
      count: invalid,
    });
  }
}

/** Lecture des passages cités dans `ai_source_passage` (Prisma). */
export function prismaCitedPassageLookup(db: {
  aiSourcePassage: {
    findMany(args: {
      where: { id: { in: string[] } };
      select: { id: true; documentId: true; sha256: true };
    }): Promise<CitedPassageRecord[]>;
  };
}): CitedPassageLookup {
  return (ids) =>
    db.aiSourcePassage.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, documentId: true, sha256: true },
    });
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
