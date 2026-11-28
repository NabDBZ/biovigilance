/**
 * Styles Biomed du rendu DOCX (M0 §10.4).
 *
 * La spec cite `packages/documents/styles/biomed.docx.json` ; le lot M0-26 ne possède que
 * `src/render/docx/**` : les styles vivent ici, en TypeScript typé. Les valeurs (police, tailles,
 * couleurs) sont une proposition neutre et lisible à faire valider par Biomed (charte graphique).
 *
 * Unités `docx` : tailles en demi-points, espacements en vingtièmes de point (twips).
 *
 * @packageDocumentation
 */
import type { IStylesOptions } from 'docx';

/** Police du corps et des titres. */
export const BIOMED_FONT = 'Arial';
/** Police à chasse fixe (code, identifiants). */
export const BIOMED_MONO_FONT = 'Courier New';
/** Couleur d'accent des titres (bleu foncé, contraste AA sur blanc). */
export const BIOMED_ACCENT = '1F3864';
/** Couleur du filigrane « brouillon » (gris clair). */
export const BIOMED_WATERMARK_COLOR = 'BFBFBF';
/** Fond des cellules d'en-tête de tableau. */
export const BIOMED_TABLE_HEADER_FILL = 'D9E2F3';

const heading = (size: number, before: number) => ({
  run: { font: BIOMED_FONT, size, bold: true, color: BIOMED_ACCENT },
  paragraph: { spacing: { before, after: 120 }, keepNext: true, keepLines: true },
});

/** Styles par défaut du document (`styles.xml`). */
export function biomedStyles(languageTag: string): IStylesOptions {
  return {
    default: {
      document: {
        run: { font: BIOMED_FONT, size: 22, language: { value: languageTag } },
        paragraph: { spacing: { after: 120, line: 276 } },
      },
      title: heading(36, 0),
      heading1: heading(32, 360),
      heading2: heading(28, 240),
      heading3: heading(24, 240),
      heading4: heading(22, 200),
      heading5: heading(22, 200),
      heading6: heading(22, 200),
      hyperlink: { run: { color: '0563C1', underline: {} } },
    },
    paragraphStyles: [
      {
        id: 'BiomedQuote',
        name: 'Biomed Quote',
        basedOn: 'Normal',
        run: { italics: true, color: '404040' },
        paragraph: { indent: { left: 720 } },
      },
      {
        id: 'BiomedCode',
        name: 'Biomed Code',
        basedOn: 'Normal',
        run: { font: BIOMED_MONO_FONT, size: 20 },
        paragraph: { spacing: { after: 0 } },
      },
      {
        id: 'BiomedHeader',
        name: 'Biomed Header',
        basedOn: 'Normal',
        run: { size: 18, color: '404040' },
        paragraph: { spacing: { after: 0 } },
      },
    ],
  };
}
