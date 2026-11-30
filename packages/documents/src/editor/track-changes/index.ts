/**
 * Suivi des modifications (lot M0-31 ; REQ-M0-017, REQ-M0-025) — **extensions maison sous
 * licence MIT** (QO-53 : aucune extension TipTap Pro).
 *
 * - Marques `insertion` et `deletion` (attributs `id`, `author`, `authorName`, `at`) : chaque
 *   suggestion est attribuable (auteur, horodatage UTC).
 * - Mode suivi (`TrackChanges`, option `enabled`) : le texte saisi reçoit une marque `insertion` ;
 *   Retour arrière et Suppr marquent le texte `deletion` au lieu de le supprimer.
 * - Fonctions pures sur le JSON (serveur et navigateur) : {@link listSuggestions},
 *   {@link resolveSuggestion} (accepter : l'insertion devient du texte ordinaire, la suppression
 *   disparaît ; refuser : l'inverse), {@link resolveAll}.
 *
 * Une suggestion non résolue bloque la soumission en revue (`countSuggestions`, M0-24).
 *
 * @packageDocumentation
 */
import { Extension, Mark, mergeAttributes, type JSONContent } from '@tiptap/core';
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state';

/** Attributs d'une marque de suggestion. */
export interface SuggestionAttrs {
  id: string;
  author: string;
  authorName: string;
  /** Instant UTC (ISO 8601). */
  at: string;
}

const suggestionAttributes = {
  id: { default: null },
  author: { default: null },
  authorName: { default: null },
  at: { default: null },
};

/** Marque d'insertion suggérée. */
export const Insertion = Mark.create({
  name: 'insertion',
  inclusive: false,
  excludes: 'deletion',
  addAttributes: () => suggestionAttributes,
  parseHTML: () => [{ tag: 'ins[data-suggestion]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'ins',
    mergeAttributes(HTMLAttributes, {
      'data-suggestion': 'insertion',
      class: 'bv-suggestion-insertion',
    }),
    0,
  ],
});

/** Marque de suppression suggérée. */
export const Deletion = Mark.create({
  name: 'deletion',
  inclusive: false,
  excludes: 'insertion',
  addAttributes: () => suggestionAttributes,
  parseHTML: () => [{ tag: 'del[data-suggestion]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'del',
    mergeAttributes(HTMLAttributes, {
      'data-suggestion': 'deletion',
      class: 'bv-suggestion-deletion',
    }),
    0,
  ],
});

/** Options du mode suivi. */
export interface TrackChangesOptions {
  enabled: boolean;
  author: { id: string; name: string };
  /** Horloge (tests). */
  now: () => Date;
  /** Identifiants (tests). */
  newId: () => string;
}

const KEY = new PluginKey('bv-track-changes');
/** Méta de transaction : ne pas marquer en suggestion (résolution, chargement). */
export const TRACK_CHANGES_SKIP_META = 'bv-track-changes-skip';
const SKIP = TRACK_CHANGES_SKIP_META;

function attrsFor(o: TrackChangesOptions): SuggestionAttrs {
  return {
    id: o.newId(),
    author: o.author.id,
    authorName: o.author.name,
    at: o.now().toISOString(),
  };
}

/** Marque `deletion` sur une plage (le texte déjà inséré en suggestion est retiré). */
function markDeletion(
  state: EditorState,
  from: number,
  to: number,
  o: TrackChangesOptions,
): Transaction | null {
  if (from >= to) return null;
  const { insertion, deletion } = state.schema.marks;
  if (!insertion || !deletion) return null;
  const tr = state.tr;
  const attrs = attrsFor(o);
  // Les insertions suggérées dans la plage sont simplement retirées (jamais acceptées).
  const ranges: [number, number][] = [];
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText && node.marks.some((m) => m.type === insertion)) {
      ranges.push([Math.max(pos, from), Math.min(pos + node.nodeSize, to)]);
    }
  });
  tr.addMark(from, to, deletion.create(attrs));
  for (const [a, b] of ranges.reverse()) tr.delete(tr.mapping.map(a), tr.mapping.map(b));
  tr.setMeta(SKIP, true);
  return tr;
}

/** Mode suivi des modifications. */
export const TrackChanges = Extension.create<TrackChangesOptions, { enabled: boolean }>({
  name: 'trackChanges',
  addStorage() {
    return { enabled: this.options.enabled };
  },
  addOptions: () => ({
    enabled: false,
    author: { id: 'unknown', name: '' },
    now: () => new Date(),
    newId: () => globalThis.crypto.randomUUID(),
  }),
  addKeyboardShortcuts() {
    const del = (dir: -1 | 1) => () => {
      if (!this.storage.enabled) return false;
      const { state, view } = this.editor;
      const { from, to, empty } = state.selection;
      const a = empty ? (dir < 0 ? from - 1 : from) : from;
      const b = empty ? (dir < 0 ? from : from + 1) : to;
      if (a < 1 || b > state.doc.content.size) return false;
      const tr = markDeletion(state, a, b, this.options);
      if (!tr) return false;
      const pos = dir < 0 ? tr.mapping.map(a) : tr.mapping.map(b);
      tr.setSelection(TextSelection.create(tr.doc, Math.min(pos, tr.doc.content.size)));
      view.dispatch(tr);
      return true;
    };
    return { Backspace: del(-1), Delete: del(1) };
  },
  addProseMirrorPlugins() {
    const options = this.options;
    const storage = this.storage;
    return [
      new Plugin({
        key: KEY,
        appendTransaction(transactions, _old, state) {
          if (!storage.enabled) return null;
          const insertion = state.schema.marks.insertion;
          if (!insertion) return null;
          const tr = state.tr;
          let changed = false;
          for (const t of transactions) {
            if (!t.docChanged || t.getMeta(SKIP) || t.getMeta('y-sync$')) continue;
            for (const map of t.mapping.maps) {
              map.forEach((_os, _oe, ns, ne) => {
                if (ne <= ns) return;
                const from = tr.mapping.map(ns);
                const to = tr.mapping.map(ne);
                let hasText = false;
                state.doc.nodesBetween(from, to, (n) => {
                  if (n.isText) hasText = true;
                });
                if (hasText) {
                  // Saisie continue : prolonge la suggestion voisine du même auteur.
                  const prev = from > 0 ? state.doc.resolve(from).nodeBefore : null;
                  const near = prev?.marks.find(
                    (m) => m.type === insertion && m.attrs.author === options.author.id,
                  );
                  tr.addMark(from, to, near ?? insertion.create(attrsFor(options)));
                  changed = true;
                }
              });
            }
          }
          if (!changed) return null;
          tr.setMeta(SKIP, true);
          return tr;
        },
      }),
    ];
  },
});

// ───────────────────────────── Fonctions pures sur le JSON ─────────────────────────────

/** Suggestion présente dans un document. */
export interface SuggestionView extends SuggestionAttrs {
  kind: 'insertion' | 'deletion';
  text: string;
}

const KINDS = ['insertion', 'deletion'] as const;

/** Suggestions d'un document, regroupées par identifiant (ordre du document). */
export function listSuggestions(doc: JSONContent | undefined): SuggestionView[] {
  const out = new Map<string, SuggestionView>();
  const visit = (n: JSONContent) => {
    for (const m of n.marks ?? []) {
      if (!(KINDS as readonly string[]).includes(m.type)) continue;
      const a = (m.attrs ?? {}) as Partial<SuggestionAttrs>;
      const id = a.id ?? `${m.type}:${a.author ?? ''}:${a.at ?? ''}`;
      const prev = out.get(id);
      if (prev) prev.text += n.text ?? '';
      else {
        out.set(id, {
          id,
          kind: m.type as SuggestionView['kind'],
          author: a.author ?? '',
          authorName: a.authorName ?? '',
          at: a.at ?? '',
          text: n.text ?? '',
        });
      }
    }
    for (const c of n.content ?? []) visit(c);
  };
  if (doc) visit(doc);
  return [...out.values()];
}

function idOf(m: { type: string; attrs?: Record<string, unknown> }): string {
  const a = m.attrs ?? {};
  return typeof a.id === 'string'
    ? a.id
    : `${m.type}:${String(a.author ?? '')}:${String(a.at ?? '')}`;
}

function transform(
  node: JSONContent,
  decide: (mark: { type: string; attrs?: Record<string, unknown> }) => 'keep' | 'unmark' | 'drop',
): JSONContent | null {
  if (node.type === 'text') {
    let marks = node.marks ?? [];
    for (const m of marks) {
      if (!(KINDS as readonly string[]).includes(m.type)) continue;
      const d = decide(m as never);
      if (d === 'drop') return null;
      if (d === 'unmark') marks = marks.filter((x) => x !== m);
    }
    const { marks: _m, ...rest } = node;
    return marks.length ? { ...rest, marks } : rest;
  }
  if (!node.content) return node;
  const content: JSONContent[] = [];
  for (const c of node.content) {
    const t = transform(c, decide);
    if (!t) continue;
    const last = content[content.length - 1];
    // Fusionne deux textes adjacents de mêmes marques (forme canonique).
    if (
      t.type === 'text' &&
      last?.type === 'text' &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(t.marks ?? [])
    ) {
      content[content.length - 1] = { ...last, text: `${last.text ?? ''}${t.text ?? ''}` };
    } else content.push(t);
  }
  return { ...node, content };
}

/** Accepte ou refuse une suggestion. */
export function resolveSuggestion(
  doc: JSONContent,
  id: string,
  decision: 'accept' | 'reject',
): JSONContent {
  return (
    transform(doc, (m) => {
      if (idOf(m) !== id) return 'keep';
      const accept = decision === 'accept';
      if (m.type === 'insertion') return accept ? 'unmark' : 'drop';
      return accept ? 'drop' : 'unmark';
    }) ?? { type: 'doc', content: [] }
  );
}

/** Accepte ou refuse toutes les suggestions. */
export function resolveAll(doc: JSONContent, decision: 'accept' | 'reject'): JSONContent {
  return (
    transform(doc, (m) => {
      const accept = decision === 'accept';
      if (m.type === 'insertion') return accept ? 'unmark' : 'drop';
      return accept ? 'drop' : 'unmark';
    }) ?? { type: 'doc', content: [] }
  );
}
