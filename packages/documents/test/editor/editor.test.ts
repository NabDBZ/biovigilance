// @vitest-environment jsdom
import { Editor, type JSONContent } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALLOW_LOCKED_REMOVAL_META,
  createEditorExtensions,
  getEditorSchema,
  isAllowedLink,
  isEditableStatus,
  mergeFieldDisplayText,
  usesFrozenMergeValues,
  validateEditorContent,
} from '../../src/editor/core/index.js';
import { renderDocx } from '../../src/render/docx/index.js';
import { openDocx } from '../render/docx/helpers.js';

// jsdom ne calcule pas la mise en page : ProseMirror mesure la sélection pour la faire défiler.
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

function makeEditor(content: JSONContent, editable = true, values: Record<string, string> = {}) {
  const element = document.createElement('div');
  document.body.append(element);
  const editor = new Editor({
    element,
    content,
    editable,
    extensions: createEditorExtensions({
      mergeField: {
        preview: (key) => ({ label: `L:${key}`, value: values[key] ?? null }),
        ariaLabel: ({ label, value, locked }) =>
          `${locked ? 'verrouillé ' : ''}${label}=${value ?? 'non résolu'}`,
      },
    }),
  });
  editors.push(editor);
  return editor;
}

const p = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const t = (text: string): JSONContent => ({ type: 'text', text });
const field = (key: string, locked = false): JSONContent => ({
  type: 'mergeField',
  attrs: { key, fallback: null, locked },
});

function fieldsIn(json: JSONContent): JSONContent[] {
  const out: JSONContent[] = [];
  const visit = (n: JSONContent) => {
    if (n.type === 'mergeField') out.push(n);
    n.content?.forEach(visit);
  };
  visit(json);
  return out;
}

describe('Schéma de l’éditeur (M0-30)', () => {
  it('contient les nœuds et marques MIT prévus au §10.3', () => {
    const schema = getEditorSchema();
    expect(Object.keys(schema.nodes)).toEqual(
      expect.arrayContaining([
        'doc',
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
        'hardBreak',
        'pageBreak',
        'mergeField',
        'text',
      ]),
    );
    expect(Object.keys(schema.marks)).toEqual(
      expect.arrayContaining(['bold', 'italic', 'underline', 'strike', 'code', 'link']),
    );
    expect(schema.nodes['mergeField']?.spec.atom).toBe(true);
    expect(schema.nodes['mergeField']?.isInline).toBe(true);
  });

  it('validateEditorContent : accepte un document conforme, refuse le reste', () => {
    expect(
      validateEditorContent({ type: 'doc', content: [p(t('a'), field('doc.number'))] }),
    ).toEqual({
      ok: true,
    });
    expect(validateEditorContent({ type: 'doc', content: [{ type: 'image' }] }).ok).toBe(false);
    // Un champ fusionné est un nœud en ligne : interdit au niveau bloc.
    expect(validateEditorContent({ type: 'doc', content: [field('doc.number')] }).ok).toBe(false);
    expect(validateEditorContent(p(t('x'))).ok).toBe(false);
    expect(validateEditorContent('pas un document').ok).toBe(false);
  });

  it('liens : seuls http, https et mailto sont permis', () => {
    expect(isAllowedLink('https://exemple.test')).toBe(true);
    expect(isAllowedLink('mailto:pv@exemple.test')).toBe(true);
    expect(isAllowedLink('javascript:alert(1)')).toBe(false);
  });

  it('tout document produit par l’éditeur est rendu en DOCX (même schéma)', async () => {
    const editor = makeEditor({ type: 'doc', content: [p(t('Début'))] });
    editor
      .chain()
      .focus('end')
      .insertContent([
        { type: 'heading', attrs: { level: 2 }, content: [t('Section')] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('Puce'))] }] },
      ])
      .run();
    const end = () => editor.state.doc.content.size;
    editor.commands.insertContentAt(end(), [{ type: 'pageBreak' }, p(t('Fin '))]);
    editor.commands.focus('end');
    editor.commands.insertMergeField({ key: 'presentation.din' });
    editor.commands.toggleBold();
    editor.commands.insertContent(' gras');
    editor.commands.focus('end');
    editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true });
    editor.commands.insertContent('Cellule');
    const json = editor.getJSON();
    expect(validateEditorContent(json)).toEqual({ ok: true });
    const result = await renderDocx({
      content: json,
      meta: {
        number: 'BIO-SOP-PV-001',
        version: '0.1',
        status: 'draft',
        title: 'Brouillon synthétique',
        language: 'fr',
      },
    });
    const opened = await openDocx(result.bytes);
    expect(opened.html).toContain('<h2>Section</h2>');
    expect(opened.html).toContain('<ul><li>Puce</li></ul>');
    expect(opened.html).toContain('<table>');
    expect(opened.html).toContain('[presentation.din]');
    expect(opened.html).toContain('<strong> gras</strong>');
    expect(opened.html).toContain('<th><p><strong>Cellule</strong></p></th>');
    expect(opened.documentXml).toContain('<w:br w:type="page"/>');
  });
});

describe('Nœud « champ fusionné » (M0-30)', () => {
  it('insertion d’un champ à la sélection ; clé mal formée refusée', () => {
    const editor = makeEditor({ type: 'doc', content: [p(t('DIN : '))] });
    editor.commands.focus('end');
    expect(editor.commands.insertMergeField({ key: 'presentation.din' })).toBe(true);
    expect(editor.commands.insertMergeField({ key: 'Pas une clé' })).toBe(false);
    const fields = fieldsIn(editor.getJSON());
    expect(fields).toEqual([
      { type: 'mergeField', attrs: { key: 'presentation.din', fallback: null, locked: false } },
    ]);
  });

  it('rendu : aperçu de la valeur, sinon repli, sinon [clé] ; nom accessible', () => {
    const editor = makeEditor(
      { type: 'doc', content: [p(field('presentation.din'), t(' '), field('org.neq', true))] },
      true,
      { 'presentation.din': '99000001' },
    );
    const dom = editor.view.dom;
    const din = dom.querySelector('[data-merge-field="presentation.din"]');
    const neq = dom.querySelector('[data-merge-field="org.neq"]');
    expect(din?.textContent).toBe('99000001');
    expect(din?.getAttribute('aria-label')).toBe('L:presentation.din=99000001');
    expect(din?.getAttribute('contenteditable')).toBe('false');
    expect(neq?.textContent).toBe('[org.neq]');
    expect(neq?.hasAttribute('data-unresolved')).toBe(true);
    expect(neq?.hasAttribute('data-locked')).toBe(true);
    expect(neq?.getAttribute('aria-label')).toBe('verrouillé L:org.neq=non résolu');
    expect(
      mergeFieldDisplayText({ key: 'a.b', fallback: 'repli' }, { label: 'x', value: null }),
    ).toBe('repli');
    expect(editor.getText()).toBe('99000001 [org.neq]');
    expect(editor.getHTML()).toContain('data-merge-field="presentation.din"');
  });

  it('le texte d’un champ ne se saisit pas : le nœud est atomique', () => {
    const editor = makeEditor({ type: 'doc', content: [p(field('doc.number'))] });
    // Sélection du nœud puis frappe : le champ est remplacé, jamais modifié de l'intérieur.
    editor.commands.setNodeSelection(1);
    editor.commands.insertContent('x');
    expect(fieldsIn(editor.getJSON())).toEqual([]);
    expect(editor.getText()).toBe('x');
  });

  it('verrouillage : un champ verrouillé ne peut pas être supprimé', () => {
    const editor = makeEditor({
      type: 'doc',
      content: [p(t('A '), field('doc.number', true), t(' B '), field('sys.today'))],
    });
    editor.commands.selectAll();
    editor.commands.deleteSelection();
    // La transaction est refusée : rien n'est supprimé.
    expect(fieldsIn(editor.getJSON()).map((f) => f.attrs?.['key'])).toEqual([
      'doc.number',
      'sys.today',
    ]);
    // Un champ non verrouillé se supprime normalement.
    editor.commands.setNodeSelection(editor.state.doc.content.size - 2);
    editor.commands.deleteSelection();
    expect(fieldsIn(editor.getJSON()).map((f) => f.attrs?.['key'])).toEqual(['doc.number']);
    // Une transaction explicitement autorisée (remplacement du gabarit) peut le retirer.
    editor.view.dispatch(
      editor.state.tr
        .delete(0, editor.state.doc.content.size)
        .setMeta(ALLOW_LOCKED_REMOVAL_META, true),
    );
    expect(fieldsIn(editor.getJSON())).toEqual([]);
  });

  it('analyse HTML (collage) : un span data-merge-field redevient un champ', () => {
    const editor = makeEditor({ type: 'doc', content: [p(t('x'))] });
    editor.commands.setContent(
      '<p>Produit <span data-merge-field="product.brand_name" data-locked="true" data-fallback="?">ignoré</span></p>',
    );
    expect(fieldsIn(editor.getJSON())).toEqual([
      { type: 'mergeField', attrs: { key: 'product.brand_name', fallback: '?', locked: true } },
    ]);
  });
});

describe('Lecture seule selon l’état de la version (M0 §3.2)', () => {
  it('seul un brouillon est modifiable ; une version figée lit merge_snapshot', () => {
    expect(isEditableStatus('draft')).toBe(true);
    for (const status of [
      'in_review',
      'approved',
      'signed',
      'submitted',
      'superseded',
      'obsolete',
    ] as const) {
      expect(isEditableStatus(status), status).toBe(false);
      expect(usesFrozenMergeValues(status), status).toBe(true);
    }
    expect(usesFrozenMergeValues('draft')).toBe(false);
  });

  it('@REQ-M0-027 un éditeur en lecture seule (version signée) n’est pas modifiable', () => {
    const editor = makeEditor({ type: 'doc', content: [p(t('Signé'))] }, false);
    expect(editor.isEditable).toBe(false);
    expect(editor.view.dom.getAttribute('contenteditable')).toBe('false');
  });
});
