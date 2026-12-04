// @vitest-environment jsdom
// IA-01 lot L7 : la prop `citation` de `DocumentEditor` transmet `onOpen` à la marque `citation`
// (clic, Entrée) pour ouvrir la visionneuse de sources du lot L6. Données synthétiques.
import { messages } from '@biovigil/i18n';
import type { JSONContent } from '@tiptap/core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CitationAttrs } from '../../src/editor/core/index.js';
import { DocumentEditor, type EditorLabels } from '../../src/editor/core/react/index.js';
import { PASSAGES } from './ai-draft-fixtures.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const emptyRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
for (const proto of [Range.prototype, Text.prototype, Element.prototype] as object[]) {
  const target = proto as { getClientRects?: unknown; getBoundingClientRect?: unknown };
  target.getClientRects ??= emptyRects;
  target.getBoundingClientRect ??= emptyRect;
}

const p1 = PASSAGES[0] as Extract<(typeof PASSAGES)[number], { passageId: string }>;
const article: CitationAttrs = {
  passageId: p1.passageId,
  sourceDocumentId: p1.sourceDocumentId,
  sourceType: 'pubmed_abstract',
  quote: 'Two cases of hepatotoxicity were reported',
  sha256: p1.sha256,
  label: '[1]',
};
const content: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Velquorastat hepatotoxicity was reported ' },
        { type: 'text', text: '[1]', marks: [{ type: 'citation', attrs: article }] },
        { type: 'text', text: '.' },
      ],
    },
  ],
};
const core = messages.fr.core as unknown as Record<string, Record<string, unknown>>;
const labels = {
  content: core['editor']?.['content'],
  readOnly: 'SYNTH',
  toolbar: core['editor']?.['toolbar'],
  mergeField: core['editor']?.['mergeField'],
  namespaces: {},
} as unknown as EditorLabels;

const roots: { root: Root; el: HTMLElement }[] = [];
afterEach(() => {
  for (const { root, el } of roots.splice(0)) {
    act(() => root.unmount());
    el.remove();
  }
});

async function mount(citation?: Parameters<typeof DocumentEditor>[0]['citation']) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () => {
    root.render(
      <DocumentEditor
        content={content}
        status="approved"
        fields={[]}
        values={{}}
        labels={labels}
        {...(citation ? { citation } : {})}
      />,
    );
  });
  const call = el.querySelector<HTMLElement>('[data-citation]');
  expect(call).not.toBeNull();
  return call!;
}

describe('DocumentEditor : prop `citation` (IA-01 L7)', () => {
  it('clic et Entrée sur un appel de citation appellent onOpen avec ses attributs', async () => {
    const onOpen = vi.fn();
    const call = await mount({ onOpen, locale: 'en' });
    expect(call.getAttribute('aria-label')).toMatch(/^Citation \[1\]: /);
    call.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    call.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith(article);
  });

  it('sans la prop : rendu inchangé (nom accessible FR), le clic n’est pas intercepté', async () => {
    const call = await mount();
    expect(call.getAttribute('aria-label')).toMatch(/^Citation \[1\] : /);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    call.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
  });
});
