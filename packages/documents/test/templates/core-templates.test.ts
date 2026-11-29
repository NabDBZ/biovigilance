// Lot M0-34 : gabarits de M0 (§10.1) en FR et EN ; lot M0-33 : comparaison de versions.
import { describe, expect, it } from 'vitest';
import { compareContents, wordDiff } from '../../src/diff/index.js';
import { validateEditorContent } from '../../src/editor/core/index.js';
import { plainText } from '../../src/repository/content.js';
import { renderDocx } from '../../src/render/docx/index.js';
import { coreTemplateCatalogue, coreTemplateContent } from '../../src/templates/index.js';

const CODES = [
  'TPL-CORE-SOP',
  'TPL-CORE-MEMO',
  'TPL-CORE-LETTER',
  'TPL-CORE-SIGPAGE',
  'TPL-CORE-AUDIT-REPORT',
  'TPL-CORE-ACCESS-REPORT',
  'TPL-CORE-TRANSFER-RECORD',
  'TPL-CORE-DISPOSAL-CERT',
  'TPL-CORE-RESTORE-TEST',
  'TPL-CORE-AUDIT-REVIEW',
];

describe('gabarits de M0', () => {
  it('REQ-M0-033 : 10 gabarits FR et EN, valides, rendus en DOCX ; la SOP porte l’historique des révisions', async () => {
    const cat = coreTemplateCatalogue();
    expect(cat.map((c) => c.code)).toEqual(CODES);
    for (const c of cat) {
      for (const lang of ['fr', 'en'] as const) {
        const content = coreTemplateContent(c.code, lang);
        expect(validateEditorContent(content), `${c.code}.${lang}`).toEqual({ ok: true });
        const out = await renderDocx({
          content: content as never,
          meta: {
            number: 'BIO-TPL-0001',
            version: '0.1',
            status: 'draft',
            title: c.titleFr,
            language: lang,
          },
        });
        expect(out.bytes.length).toBeGreaterThan(1000);
      }
    }
    const sopFr = plainText(coreTemplateContent('TPL-CORE-SOP', 'fr') as never);
    const sopEn = plainText(coreTemplateContent('TPL-CORE-SOP', 'en') as never);
    expect(sopFr).toContain('Historique des révisions');
    expect(sopFr).toMatch(/Version\s+Date\s+Motif\s+Auteur/);
    expect(sopEn).toContain('Revision history');
    expect(cat.find((c) => c.code === 'TPL-CORE-SOP')?.signaturePlan).toEqual([
      { order: 1, meaning: 'authored' },
      { order: 2, meaning: 'reviewed', role: 'qa' },
      { order: 3, meaning: 'approved' },
    ]);
    expect(() => coreTemplateContent('../etc', 'fr')).toThrow();
  });
});

describe('comparaison de versions', () => {
  const para = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
  it('blocs égaux, insérés, supprimés, modifiés ; mots ; champs fusionnés', () => {
    const from = {
      type: 'doc',
      content: [para('Objet de la procédure.'), para('Ancien bloc retiré.'), para('Fin.')],
    };
    const to = {
      type: 'doc',
      content: [
        para('Objet révisé de la procédure.'),
        para('Fin.'),
        para('Nouveau bloc ajouté totalement différent.'),
      ],
    };
    const diff = compareContents(
      { doc: from as never, snapshot: { 'presentation.din': { value: '99000001' } } as never },
      { doc: to as never, snapshot: { 'presentation.din': { value: '99000002' } } as never },
    );
    expect(diff.blocks.map((b) => b.op)).toEqual(['modify', 'delete', 'equal', 'insert']);
    expect(diff.mergeFieldChanges).toEqual([
      { key: 'presentation.din', before: '99000001', after: '99000002' },
    ]);
    expect(wordDiff('Objet de la procédure.', 'Objet révisé de la procédure.')).toEqual([
      { op: 'equal', text: 'Objet ' },
      { op: 'insert', text: 'révisé ' },
      { op: 'equal', text: 'de la procédure.' },
    ]);
  });
});
