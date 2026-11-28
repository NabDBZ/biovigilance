import { isBiovigilError } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  docxFileName,
  renderDocx,
  renderLocale,
  resolveMergeValue,
  type RenderDocxInput,
} from '../../../src/render/docx/index.js';
import { REFERENCE_CASES, SNAPSHOT } from './fixtures.js';
import { openDocx, xmlText } from './helpers.js';

const byName = (name: string) => {
  const found = REFERENCE_CASES.find((c) => c.name === name);
  if (!found) throw new Error(name);
  return found;
};

async function render(name: string, over: Partial<RenderDocxInput> = {}) {
  const c = byName(name);
  const result = await renderDocx({
    content: c.content,
    meta: c.meta,
    ...(c.mergeSnapshot ? { mergeSnapshot: c.mergeSnapshot } : {}),
    ...over,
  });
  return { result, opened: await openDocx(result.bytes) };
}

async function expectBiovigilError(promise: Promise<unknown>, code: string, i18nKey: string) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(isBiovigilError(error)).toBe(true);
  expect(error).toMatchObject({ code, i18nKey });
}

describe('Rendu DOCX : fidélité du contenu (M0-26)', () => {
  it('titres, paragraphes et marques sont relus par mammoth', async () => {
    const { opened } = await render('03-titres');
    expect(opened.html).toContain('<h1>Titre 1</h1>');
    expect(opened.html).toContain('<h2>Titre 2</h2>');
    expect(opened.html).toContain('<h3>Titre 3</h3>');
    expect(opened.html).toContain('<p>Corps.</p>');

    const marks = await render('04-marques');
    expect(marks.opened.html).toContain('<strong>gras</strong>');
    expect(marks.opened.html).toContain('<em>italique</em>');
    expect(marks.opened.html).toContain('<s>barré</s>');
    expect(marks.opened.html).toContain('<strong><em>gras-italique</em></strong>');
    expect(marks.opened.documentXml).toContain('<w:u w:val="single"/>');
    expect(marks.opened.documentXml).toContain('Courier New');
  });

  it('listes à puces, numérotées, imbriquées et départ particulier', async () => {
    const bullets = await render('05-liste-puces');
    expect(bullets.opened.html).toContain('<ul><li>Premier</li><li>Deuxième</li></ul>');

    const ordered = await render('06-liste-numerotee');
    expect(ordered.opened.html).toContain('<ol><li>Étape un</li><li>Étape deux</li></ol>');

    const nested = await render('07-listes-imbriquees');
    expect(nested.opened.html).toContain(
      '<ol><li>Parent<ol><li>Enfant A</li><li>Enfant B</li></ol></li><li>Parent 2<ul><li>Puce imbriquée</li></ul></li></ol>',
    );

    const start = await render('08-liste-depart-5');
    expect(start.opened.numberingXml).toMatch(/<w:start w:val="5"\/>/);
  });

  it('tableaux : en-têtes répétés et ombrés, fusion de colonnes et de lignes', async () => {
    const { opened } = await render('09-tableau');
    expect(opened.html).toContain('<table>');
    expect(opened.html).toContain(
      '<thead><tr><th><p><strong>Produit</strong></p></th><th><p><strong>DIN</strong></p></th></tr></thead>',
    );
    expect(opened.html).toContain(
      '<tbody><tr><td><p>SYNTHÉTAMINE</p></td><td><p>99000001</p></td></tr></tbody>',
    );
    expect(opened.documentXml).toContain('<w:tblHeader/>');
    expect(opened.documentXml).toContain('w:fill="D9E2F3"');

    const spans = await render('10-tableau-fusions');
    expect(spans.opened.documentXml).toContain('<w:gridSpan w:val="2"/>');
    expect(spans.opened.documentXml).toContain('<w:vMerge w:val="restart"/>');
    expect(spans.opened.html).toContain('colspan="2"');
    expect(spans.opened.html).toContain('rowspan="2"');
  });

  it('citation, règle, saut de page, retour à la ligne, alignement, lien, code', async () => {
    expect((await render('14-citation-regle')).opened.documentXml).toContain(
      '<w:pStyle w:val="BiomedQuote"/>',
    );
    expect((await render('15-saut-de-page')).opened.documentXml).toContain('<w:br w:type="page"/>');
    const br = await render('16-retour-ligne-alignement');
    expect(br.opened.html).toContain('Ligne 1<br />Ligne 2');
    expect(br.opened.documentXml).toContain('<w:jc w:val="center"/>');
    expect((await render('17-lien')).opened.html).toContain(
      '<a href="https://exemple.test/procedure">Lien synthétique</a>',
    );
    const code = await render('19-bloc-code');
    expect(xmlText(code.opened.documentXml)).toContain('ligne Aligne B');
    expect(code.opened.documentXml).toMatch(
      /ligne A<\/w:t><\/w:r><w:r>(<w:rPr>.*?<\/w:rPr>)?<w:br\/>/,
    );
    expect(code.opened.documentXml).toContain('<w:pStyle w:val="BiomedCode"/>');
  });

  it('un lien non web (javascript:) est rendu comme du texte simple', async () => {
    const { result } = await render('17-lien', {
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'piège',
                marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
              },
            ],
          },
        ],
      },
    });
    const opened = await openDocx(result.bytes);
    expect(opened.html).toBe('<p>piège</p>');
  });
});

describe('Rendu DOCX : champs fusionnés (M0 §10.2)', () => {
  it('@REQ-M0-034 @REQ-M0-037 une version figée rend les valeurs de son merge_snapshot', async () => {
    const { opened, result } = await render('11-champs-fusionnes');
    expect(opened.html).toContain('<p>Produit : SYNTHÉTAMINE (synthétique) — DIN 99000001</p>');
    expect(result.mergeFieldKeys).toEqual(['presentation.din', 'product.brand_name']);
  });

  it('@REQ-M0-034 une version figée avec un champ non résolu est refusée', async () => {
    const c = byName('11-champs-fusionnes');
    await expectBiovigilError(
      renderDocx({ content: c.content, meta: c.meta, mergeSnapshot: {} }),
      'INVALID_STATE',
      'core.documents.errors.unresolvedMergeField',
    );
    await expectBiovigilError(
      renderDocx({
        content: c.content,
        meta: c.meta,
        mergeSnapshot: { ...SNAPSHOT, 'presentation.din': { value: null } },
      }),
      'INVALID_STATE',
      'core.documents.errors.unresolvedMergeField',
    );
  });

  it('brouillon : valeur de repli, sinon repère [clé] surligné', async () => {
    expect((await render('12-champ-brouillon-repli')).opened.html).toContain(
      'Titulaire : Titulaire à confirmer',
    );
    const marker = await render('13-champ-brouillon-repere');
    expect(marker.opened.html).toContain('DIN : [presentation.din]');
    expect(marker.opened.documentXml).toContain('<w:highlight w:val="yellow"/>');
  });

  it('resolveMergeValue : l’instantané prime sur la valeur de repli', () => {
    expect(resolveMergeValue('a', 'repli', { a: { value: 'v' } }, 'draft')).toEqual({
      text: 'v',
      placeholder: false,
    });
    expect(resolveMergeValue('a', 'repli', undefined, 'draft')).toEqual({
      text: 'repli',
      placeholder: false,
    });
    expect(() => resolveMergeValue('a', 'repli', undefined, 'signed')).toThrow('INVALID_STATE');
  });
});

describe('Rendu DOCX : en-tête, pied, filigrane, langue', () => {
  it('@REQ-M0-041 en-tête « numéro — version — statut » et pied avec numéro de page', async () => {
    const { opened } = await render('20-sop-complete');
    expect(xmlText(opened.headersXml)).toContain('BIO-SOP-PV-001 — version 2.0 — Signé');
    const footer = xmlText(opened.footersXml);
    expect(footer).toContain('BIO-SOP-PV-001 — v2.0');
    expect(footer).toContain('Page ');
    expect(footer).toContain(' de ');
    expect(opened.footersXml).toContain('PAGE');
    expect(opened.footersXml).toContain('NUMPAGES');
    expect(opened.coreXml).toContain('<dc:title>Procédure synthétique</dc:title>');
  });

  it('filigrane « BROUILLON — NON APPROUVÉ » sur une version non signée seulement', async () => {
    for (const status of ['draft', 'in_review', 'approved'] as const) {
      const { opened } = await render('02-paragraphe', {
        meta: { ...byName('02-paragraphe').meta, status },
      });
      expect(opened.headersXml, status).toContain('string="BROUILLON — NON APPROUVÉ"');
    }
    for (const status of ['signed', 'submitted', 'superseded', 'obsolete'] as const) {
      const { opened } = await render('02-paragraphe', {
        meta: { ...byName('02-paragraphe').meta, status },
      });
      expect(opened.headersXml, status).not.toContain('v:textpath');
    }
  });

  it('@REQ-M0-043 le document sort dans la langue choisie (w:lang, libellés)', async () => {
    const en = await render('18-anglais');
    expect(en.result.language).toBe('en');
    expect(en.opened.stylesXml).toContain('w:val="en-CA"');
    expect(xmlText(en.opened.headersXml)).toContain('BIO-SOP-PV-001 — version 1.0 — Approved');
    expect(en.opened.headersXml).toContain('string="DRAFT — NOT APPROVED"');
    expect(xmlText(en.opened.footersXml)).toContain(' of ');

    const fr = await render('02-paragraphe');
    expect(fr.opened.stylesXml).toContain('w:val="fr-CA"');

    const forced = await render('02-paragraphe', { language: 'en' });
    expect(forced.result.language).toBe('en');
    expect(forced.result.fileName).toBe('BIO-SOP-PV-001_v1.0_en.docx');
  });

  it('langue par défaut : bilingue et autre → français', () => {
    expect(renderLocale({ language: 'bilingual' })).toBe('fr');
    expect(renderLocale({ language: 'other' })).toBe('fr');
    expect(renderLocale({ language: 'en' })).toBe('en');
    expect(renderLocale({ language: 'fr' }, 'en')).toBe('en');
  });
});

describe('Rendu DOCX : nom de fichier, intégrité, erreurs', () => {
  it('@REQ-M0-060 aucune PII dans le nom du fichier (ni titre ni texte libre)', async () => {
    const { result } = await render('02-paragraphe', {
      meta: { ...byName('02-paragraphe').meta, title: 'Cas CANARI-PII-0001 Jean Synthétique' },
    });
    expect(result.fileName).toBe('BIO-SOP-PV-001_v1.0_fr.docx');
    expect(result.fileName).not.toContain('CANARI');
    expect(docxFileName({ number: '../BIO X/é', version: '1.0', locale: 'fr' })).toBe(
      'BIO_X_v1.0_fr.docx',
    );
    expect(docxFileName({ number: '...', version: '1.0', locale: 'en' })).toBe('x_v1.0_en.docx');
  });

  it('SHA-256 des octets produits et version du générateur', async () => {
    const { result } = await render('02-paragraphe');
    const { createHash } = await import('node:crypto');
    expect(result.sha256).toBe(createHash('sha256').update(result.bytes).digest('hex'));
    expect(result.generatorVersion).toMatch(/^biovigil-docx\/\d+\.\d+\.\d+ \(docx \d/);
  });

  it('un contenu qui n’est pas un document TipTap est refusé', async () => {
    const meta = byName('02-paragraphe').meta;
    await expectBiovigilError(
      renderDocx({ content: { type: 'paragraph' }, meta }),
      'VALIDATION',
      'core.documents.errors.invalidContent',
    );
  });

  it('un nœud ou une marque inconnus sont refusés (aucune perte silencieuse)', async () => {
    const meta = byName('02-paragraphe').meta;
    await expectBiovigilError(
      renderDocx({ content: { type: 'doc', content: [{ type: 'image' }] }, meta }),
      'VALIDATION',
      'core.documents.errors.unsupportedNode',
    );
    await expectBiovigilError(
      renderDocx({
        content: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'emoji' }] }],
        },
        meta,
      }),
      'VALIDATION',
      'core.documents.errors.unsupportedNode',
    );
    await expectBiovigilError(
      renderDocx({
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'x', marks: [{ type: 'deletion' }] }],
            },
          ],
        },
        meta,
      }),
      'VALIDATION',
      'core.documents.errors.unsupportedNode',
    );
  });
});
