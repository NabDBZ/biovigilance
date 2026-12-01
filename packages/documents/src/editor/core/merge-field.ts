/**
 * Nœud TipTap `mergeField {key, fallback, locked}` (M0 §10.3).
 *
 * - Nœud en ligne **atomique** : son texte n'est jamais saisi à la main ; il affiche l'aperçu de la
 *   valeur (ou `[clé]` tant qu'elle n'est pas résolue) et porte un nom accessible.
 * - **Verrouillage** : un champ `locked` (ex. imposé par un gabarit) ne peut pas être supprimé par
 *   une transaction d'édition ; seule une transaction marquée {@link ALLOW_LOCKED_REMOVAL_META}
 *   (ex. remplacement du gabarit) le peut.
 * - La valeur rendue dans un DOCX vient de l'instantané `merge_snapshot`, jamais du nœud.
 *
 * @packageDocumentation
 */
import { mergeAttributes, Node } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';

/** Méta de transaction qui autorise la suppression d'un champ verrouillé. */
export const ALLOW_LOCKED_REMOVAL_META = 'biovigil.allowLockedMergeFieldRemoval';

/** Attributs du nœud. */
export interface MergeFieldAttrs {
  key: string;
  fallback: string | null;
  locked: boolean;
}

/** Aperçu d'un champ affiché dans l'éditeur. */
export interface MergeFieldPreview {
  label: string;
  /** Valeur résolue ; `null` si non résolue. */
  value: string | null;
}

/** Options du nœud. */
export interface MergeFieldOptions {
  /** Aperçu d'une clé (libellé traduit et valeur) ; par défaut, la clé sans valeur. */
  preview: (key: string) => MergeFieldPreview;
  /** Nom accessible d'un champ (libellés traduits par l'appelant). */
  ariaLabel: (input: {
    key: string;
    label: string;
    value: string | null;
    locked: boolean;
  }) => string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mergeField: {
      /** Insère un champ fusionné à la sélection. */
      insertMergeField: (attrs: {
        key: string;
        fallback?: string | null;
        locked?: boolean;
      }) => ReturnType;
    };
  }
}

/** Comptage des champs verrouillés d'un document (par clé). */
export function countLockedMergeFields(doc: PmNode): Map<string, number> {
  const counts = new Map<string, number>();
  doc.descendants((node) => {
    if (node.type.name === 'mergeField' && node.attrs['locked'] === true) {
      const key = String(node.attrs['key']);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  });
  return counts;
}

/** Vrai si la transaction supprime au moins un champ verrouillé. */
export function removesLockedMergeField(tr: Transaction): boolean {
  if (!tr.docChanged || tr.getMeta(ALLOW_LOCKED_REMOVAL_META) === true) return false;
  const before = countLockedMergeFields(tr.before);
  if (before.size === 0) return false;
  const after = countLockedMergeFields(tr.doc);
  for (const [key, count] of before) {
    if ((after.get(key) ?? 0) < count) return true;
  }
  return false;
}

const KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

/** Texte affiché d'un champ dans l'éditeur. */
export function mergeFieldDisplayText(
  attrs: Pick<MergeFieldAttrs, 'key' | 'fallback'>,
  preview: MergeFieldPreview,
): string {
  if (preview.value) return preview.value;
  if (attrs.fallback) return attrs.fallback;
  return `[${attrs.key}]`;
}

/** Extension TipTap du champ fusionné. */
export const MergeField = Node.create<MergeFieldOptions>({
  name: 'mergeField',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      preview: (key) => ({ label: key, value: null }),
      ariaLabel: ({ label, value }) => `${label}: ${value ?? ''}`,
    };
  },

  addAttributes() {
    return {
      key: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-merge-field') ?? '',
        renderHTML: (attrs) => ({ 'data-merge-field': attrs['key'] }),
      },
      fallback: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-fallback'),
        renderHTML: (attrs) => (attrs['fallback'] ? { 'data-fallback': attrs['fallback'] } : {}),
      },
      locked: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-locked') === 'true',
        renderHTML: (attrs) => (attrs['locked'] ? { 'data-locked': 'true' } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-merge-field]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const attrs = node.attrs as MergeFieldAttrs;
    return [
      'span',
      mergeAttributes(HTMLAttributes, { class: 'bv-merge-field' }),
      mergeFieldDisplayText(attrs, this.options.preview(attrs.key)),
    ];
  },

  renderText({ node }) {
    const attrs = node.attrs as MergeFieldAttrs;
    return mergeFieldDisplayText(attrs, this.options.preview(attrs.key));
  },

  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement('span');
      let current = node;
      const render = () => {
        const attrs = current.attrs as MergeFieldAttrs;
        const preview = this.options.preview(attrs.key);
        dom.className = 'bv-merge-field';
        dom.setAttribute('data-merge-field', attrs.key);
        dom.toggleAttribute('data-locked', attrs.locked);
        dom.toggleAttribute('data-unresolved', !preview.value);
        dom.setAttribute('contenteditable', 'false');
        // `role="img"` : le nom accessible (libellé + valeur) est annoncé d'un bloc.
        dom.setAttribute('role', 'img');
        dom.setAttribute(
          'aria-label',
          this.options.ariaLabel({
            key: attrs.key,
            label: preview.label,
            value: preview.value,
            locked: attrs.locked,
          }),
        );
        dom.textContent = mergeFieldDisplayText(attrs, preview);
      };
      render();
      // Les aperçus peuvent changer sans que le nœud change (résolution asynchrone).
      editor.on('transaction', render);
      return {
        dom,
        update(updated) {
          if (updated.type !== current.type) return false;
          current = updated;
          render();
          return true;
        },
        destroy() {
          editor.off('transaction', render);
        },
      };
    };
  },

  addCommands() {
    return {
      insertMergeField:
        ({ key, fallback = null, locked = false }) =>
        ({ commands }) => {
          if (!KEY_PATTERN.test(key)) return false;
          return commands.insertContent({ type: this.name, attrs: { key, fallback, locked } });
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('biovigilMergeFieldLock'),
        filterTransaction: (tr) => !removesLockedMergeField(tr),
      }),
    ];
  },
});
