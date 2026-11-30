/**
 * Ancres de commentaires (lot M0-31) — extension maison sous licence MIT (QO-53).
 *
 * La marque `commentAnchor` (attribut `anchorId`) relie un passage à un fil de commentaires
 * (`document_comments.anchor_id`). Le texte des commentaires n'est jamais stocké dans le contenu.
 *
 * @packageDocumentation
 */
import { Mark, mergeAttributes, type JSONContent } from '@tiptap/core';

/** Marque d'ancre de commentaire. */
export const CommentAnchor = Mark.create({
  name: 'commentAnchor',
  inclusive: false,
  addAttributes: () => ({ anchorId: { default: null } }),
  parseHTML: () => [{ tag: 'span[data-comment-anchor]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, {
      'data-comment-anchor': HTMLAttributes.anchorId,
      class: 'bv-comment-anchor',
    }),
    0,
  ],
});

/** Ancres présentes dans un document (identifiant → texte ancré). */
export function commentAnchors(doc: JSONContent | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (n: JSONContent) => {
    for (const m of n.marks ?? []) {
      if (m.type !== 'commentAnchor') continue;
      const id = m.attrs?.anchorId;
      if (typeof id === 'string') out.set(id, `${out.get(id) ?? ''}${n.text ?? ''}`);
    }
    for (const c of n.content ?? []) visit(c);
  };
  if (doc) visit(doc);
  return out;
}
