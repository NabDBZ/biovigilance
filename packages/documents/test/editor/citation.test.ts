// @vitest-environment jsdom
// IA-01 lot L5 : marque `citation` (attributs, schéma serveur, rendu accessible FR/EN, clavier,
// conservation à l'édition, à la collaboration et à l'enregistrement).
import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonFromYDoc, Y, yStateFromJson } from '../../src/editor/collab/index.js';
import {
  citationAriaLabel,
  citationAttrsSchema,
  createEditorExtensions,
  findInvalidCitations,
  listCitations,
  validateEditorContent,
  type CitationAttrs,
} from '../../src/editor/core/index.js';
import { parseTiptapContent, verifyCitationPassages } from '../../src/repository/content.js';
import { PASSAGES } from './ai-draft-fixtures.js';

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

const p1 = PASSAGES[0] as Extract<(typeof PASSAGES)[number], { passageId: string }>;
const article: CitationAttrs = {
  passageId: p1.passageId,
  sourceDocumentId: p1.sourceDocumentId,
  sourceType: 'pubmed_abstract',
  quote: 'Two cases of hepatotoxicity were reported',
  sha256: p1.sha256,
  label: '[1]',
};

const docWith = (attrs: Record<string, unknown>): JSONContent => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Velquorastat hepatotoxicity was reported ' },
        {
          type: 'text',
          text: String(attrs['label'] ?? '[1]'),
          marks: [{ type: 'citation', attrs }],
        },
        { type: 'text', text: '.' },
      ],
    },
  ],
});

function makeEditor(content: JSONContent, onOpen = vi.fn(), locale: 'fr' | 'en' = 'fr') {
  const element = document.createElement('div');
  document.body.append(element);
  const editor = new Editor({
    element,
    content,
    extensions: createEditorExtensions({ citation: { locale, onOpen } }),
  });
  editors.push(editor);
  return { editor, element, onOpen };
}

describe('marque `citation`', () => {
  it('schéma : attributs requis, agrégat sans passage, libellé entre crochets', () => {
    expect(citationAttrsSchema.safeParse(article).success).toBe(true);
    expect(citationAttrsSchema.safeParse({ ...article, sha256: 'abc' }).success).toBe(false);
    expect(citationAttrsSchema.safeParse({ ...article, passageId: null }).success).toBe(false);
    expect(citationAttrsSchema.safeParse({ ...article, sourceType: 'embase' }).success).toBe(false);
    expect(citationAttrsSchema.safeParse({ ...article, label: '1' }).success).toBe(false);
    expect(citationAttrsSchema.safeParse({ ...article, extra: 1 }).success).toBe(false);
    expect(
      citationAttrsSchema.safeParse({
        ...article,
        sourceType: 'snapshot_aggregate',
        passageId: null,
        sourceDocumentId: null,
        label: '[Données]',
      }).success,
    ).toBe(true);
  });

  it('validation serveur : un document aux attributs non conformes est refusé', () => {
    expect(validateEditorContent(docWith(article))).toEqual({ ok: true });
    expect(findInvalidCitations(docWith({ ...article, quote: '' }))).toHaveLength(1);
    expect(validateEditorContent(docWith({ ...article, passageId: 'x' })).ok).toBe(false);
    expect(() => parseTiptapContent(docWith({ ...article, sha256: null }))).toThrowError(
      expect.objectContaining({ i18nKey: 'core.documents.errors.invalidContent' }) as Error,
    );
  });

  it('REQ-IA-007 REQ-IA-014 validation serveur : passage inexistant ou empreinte différente refusés', async () => {
    const doc = parseTiptapContent(docWith(article));
    const ok = { id: p1.passageId, documentId: p1.sourceDocumentId, sha256: p1.sha256 };
    await expect(verifyCitationPassages(doc, async () => [ok])).resolves.toBeUndefined();
    await expect(verifyCitationPassages(doc, async () => [])).rejects.toMatchObject({
      i18nKey: 'core.documents.errors.invalidCitation',
    });
    await expect(
      verifyCitationPassages(doc, async () => [{ ...ok, sha256: 'f'.repeat(64) }]),
    ).rejects.toMatchObject({ i18nKey: 'core.documents.errors.invalidCitation' });
    await expect(
      verifyCitationPassages(doc, async () => [{ ...ok, documentId: p1.passageId }]),
    ).rejects.toMatchObject({ i18nKey: 'core.documents.errors.invalidCitation' });
    // Aucun passage cité : aucune lecture.
    const lookup = vi.fn();
    await verifyCitationPassages(
      parseTiptapContent({ type: 'doc', content: [{ type: 'paragraph' }] }),
      lookup,
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  it('REQ-IA-013 rendu : appel focalisable, nom accessible FR/EN, sans texte en dur ; clic, Entrée et Espace ouvrent la source', () => {
    const { element, onOpen } = makeEditor(docWith(article));
    const call = element.querySelector<HTMLElement>('[data-citation]')!;
    expect(call.textContent).toBe('[1]');
    expect(call.getAttribute('role')).toBe('button');
    expect(call.getAttribute('tabindex')).toBe('0');
    expect(call.getAttribute('aria-label')).toBe(
      'Citation [1] : article de la bibliographie (annexe 7). Ouvrir la source.',
    );
    expect(call.getAttribute('data-passage-id')).toBe(article.passageId);
    expect(citationAriaLabel(article, 'en')).toBe(
      'Citation [1]: article in the bibliography (Appendix 7). Open the source.',
    );

    call.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    call.focus();
    call.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    call.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(onOpen).toHaveBeenCalledTimes(3);
    expect(onOpen).toHaveBeenLastCalledWith(article);
  });

  it('édition : les attributs survivent à la saisie autour de l’appel et au copier-coller HTML', () => {
    const { editor } = makeEditor(docWith(article));
    editor.commands.setTextSelection(1);
    editor.commands.insertContent('Note: ');
    // Saisie juste après l'appel : la marque n'est pas étendue (non inclusive).
    const after = editor.state.doc.textContent.indexOf('[1]') + 1 + 3;
    editor.commands.setTextSelection(after);
    editor.commands.insertContent('x');
    expect(listCitations(editor.getJSON())).toEqual([{ attrs: article, text: '[1]' }]);

    const html = editor.getHTML();
    const { editor: pasted } = makeEditor({ type: 'doc', content: [{ type: 'paragraph' }] });
    pasted.commands.setContent(html);
    expect(listCitations(pasted.getJSON())).toEqual([{ attrs: article, text: '[1]' }]);
  });

  it('collaboration et enregistrement : aller-retour Yjs et JSON sans perte', () => {
    const json = docWith(article);
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, yStateFromJson(json));
    const back = jsonFromYDoc(ydoc) as JSONContent;
    expect(listCitations(back)).toEqual([{ attrs: article, text: '[1]' }]);
    expect(listCitations(JSON.parse(JSON.stringify(parseTiptapContent(back))))).toEqual(
      listCitations(json),
    );
  });
});
