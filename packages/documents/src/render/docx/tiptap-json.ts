/**
 * Forme JSON d'un document TipTap / ProseMirror (`document_versions.content_ref` et
 * `frozen_content`, M0 §5.2) telle que le rendu DOCX la lit.
 *
 * Le rendu ne dépend pas de TipTap : il parcourt le JSON. Les types de nœuds et de marques acceptés
 * sont ceux de l'éditeur M0 (§10.3) ; tout autre type est refusé (aucune perte silencieuse de
 * contenu, ALCOA « complet »).
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Marque TipTap (gras, italique, lien…). */
export interface TiptapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

/** Nœud TipTap. */
export interface TiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNode[];
  text?: string;
  marks?: TiptapMark[];
}

/** Document TipTap (racine `doc`). */
export interface TiptapDoc extends TiptapNode {
  type: 'doc';
  content: TiptapNode[];
}

/** Nœuds de bloc rendus en DOCX. */
export const BLOCK_NODE_TYPES = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'pageBreak',
] as const;

/** Nœuds en ligne rendus en DOCX. */
export const INLINE_NODE_TYPES = ['text', 'hardBreak', 'mergeField'] as const;

/** Marques rendues en DOCX. */
export const MARK_TYPES = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'subscript',
  'superscript',
  // Ancre de commentaire (M0-31) : sans effet sur le rendu.
  'commentAnchor',
  // Appel de citation (IA-01 lot L5) : rendu en texte `(1)`, jamais ses attributs.
  'citation',
] as const;

const markSchema: z.ZodType<TiptapMark> = z
  .object({ type: z.string().min(1), attrs: z.record(z.string(), z.unknown()).optional() })
  .passthrough();

const nodeSchema: z.ZodType<TiptapNode> = z.lazy(() =>
  z
    .object({
      type: z.string().min(1),
      attrs: z.record(z.string(), z.unknown()).optional(),
      content: z.array(nodeSchema).optional(),
      text: z.string().optional(),
      marks: z.array(markSchema).optional(),
    })
    .passthrough(),
);

/** Schéma structurel d'un document TipTap (racine `doc`). */
export const tiptapDocSchema = z
  .object({ type: z.literal('doc'), content: z.array(nodeSchema) })
  .passthrough() as unknown as z.ZodType<TiptapDoc>;
