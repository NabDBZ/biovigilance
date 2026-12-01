/**
 * Extraction des champs fusionnés d'un document TipTap.
 *
 * @packageDocumentation
 */
import type { TiptapNode } from '../render/docx/tiptap-json.js';

/** Clés distinctes et triées des nœuds `mergeField` d'un document (ou d'un sous-arbre). */
export function collectMergeFieldKeys(node: TiptapNode | undefined): string[] {
  const keys = new Set<string>();
  const visit = (n: TiptapNode) => {
    if (n.type === 'mergeField' && typeof n.attrs?.['key'] === 'string') {
      keys.add(n.attrs['key']);
    }
    for (const child of n.content ?? []) visit(child);
  };
  if (node) visit(node);
  return [...keys].sort();
}
