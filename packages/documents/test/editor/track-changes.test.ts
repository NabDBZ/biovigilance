// @vitest-environment jsdom
// Lot M0-31 : suivi des modifications et ancres de commentaires (extensions maison MIT).
import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  commentAnchors,
  createEditorExtensions,
  listSuggestions,
  resolveAll,
  resolveSuggestion,
  validateEditorContent,
} from '../../src/editor/core/index.js';
import { countSuggestions } from '../../src/repository/content.js';

const emptyRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
for (const proto of [Range.prototype, Text.prototype, Element.prototype] as object[]) {
  const target = proto as { getClientRects?: unknown; getBoundingClientRect?: unknown };
  target.getClientRects ??= emptyRects;
  target.getBoundingClientRect ??= emptyRect;
}

const editors: Editor[] = [];
afterEach(() => {
  while (editors.length) editors.pop()?.destroy();
});

const doc = (text: string): JSONContent => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

function makeEditor(author: { id: string; name: string }, content: JSONContent, at: string) {
  const element = document.createElement('div');
  document.body.append(element);
  let n = 0;
  const editor = new Editor({
    element,
    content,
    extensions: createEditorExtensions({
      trackChanges: {
        enabled: true,
        author,
        now: () => new Date(at),
        newId: () => `${author.id}-${++n}`,
      },
    }),
  });
  editors.push(editor);
  return editor;
}

describe('suivi des modifications', () => {
  it('REQ-M0-017 : deux rédacteurs, chaque suggestion indique son auteur et son horodatage', () => {
    const a = makeEditor(
      { id: 'u-a', name: 'Rédactrice A' },
      doc('Texte initial.'),
      '2027-01-10T15:00:00.000Z',
    );
    a.commands.setTextSelection(a.state.doc.content.size - 1);
    a.commands.insertContent(' Ajout A');
    const afterA = a.getJSON();
    const b = makeEditor({ id: 'u-b', name: 'Rédacteur B' }, afterA, '2027-01-10T16:00:00.000Z');
    // B supprime « initial » (sélection puis Retour arrière).
    b.commands.setTextSelection({ from: 7, to: 14 });
    b.commands.keyboardShortcut('Backspace');
    const json = b.getJSON();
    expect(validateEditorContent(json)).toEqual({ ok: true });
    const s = listSuggestions(json);
    expect(s).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'insertion',
          author: 'u-a',
          authorName: 'Rédactrice A',
          at: '2027-01-10T15:00:00.000Z',
          text: ' Ajout A',
        }),
        expect.objectContaining({
          kind: 'deletion',
          author: 'u-b',
          at: '2027-01-10T16:00:00.000Z',
          text: 'initial',
        }),
      ]),
    );
    // La soumission en revue reste bloquée tant qu'une suggestion subsiste (countSuggestions).
    expect(countSuggestions(json as never)).toBeGreaterThan(0);
    const del = s.find((x) => x.kind === 'deletion')!;
    const ins = s.find((x) => x.kind === 'insertion')!;
    const accepted = resolveSuggestion(resolveSuggestion(json, del.id, 'accept'), ins.id, 'reject');
    expect(countSuggestions(accepted as never)).toBe(0);
    expect(accepted.content?.[0]?.content).toEqual([{ type: 'text', text: 'Texte .' }]);
  });

  it('accepter ou refuser tout ; ancres de commentaires', () => {
    const json: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Avant ' },
            {
              type: 'text',
              text: 'ajouté',
              marks: [
                { type: 'insertion', attrs: { id: 'i1', author: 'u', authorName: 'U', at: 'x' } },
              ],
            },
            {
              type: 'text',
              text: ' retiré',
              marks: [
                { type: 'deletion', attrs: { id: 'd1', author: 'u', authorName: 'U', at: 'x' } },
              ],
            },
            {
              type: 'text',
              text: ' ancre',
              marks: [{ type: 'commentAnchor', attrs: { anchorId: 'c1' } }],
            },
          ],
        },
      ],
    };
    expect(validateEditorContent(json)).toEqual({ ok: true });
    const text = (d: JSONContent) => (d.content?.[0]?.content ?? []).map((n) => n.text).join('');
    expect(text(resolveAll(json, 'accept'))).toBe('Avant ajouté ancre');
    expect(text(resolveAll(json, 'reject'))).toBe('Avant  retiré ancre');
    expect(commentAnchors(json).get('c1')).toBe(' ancre');
  });
});
