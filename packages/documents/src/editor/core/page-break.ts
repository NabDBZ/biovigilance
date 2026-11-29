/**
 * Nœud TipTap `pageBreak` (saut de page, M0 §10.3), rendu `<w:br w:type="page"/>` en DOCX.
 *
 * @packageDocumentation
 */
import { mergeAttributes, Node } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: {
      /** Insère un saut de page. */
      setPageBreak: () => ReturnType;
    };
  }
}

/** Extension du saut de page. */
export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-page-break]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-page-break': 'true',
        class: 'bv-page-break',
        role: 'separator',
      }),
    ];
  },

  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name }),
    };
  },
});
