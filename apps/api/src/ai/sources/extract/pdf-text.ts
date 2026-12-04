/**
 * Extraction PDF → texte par page, avec lignes et décalages (IA-01 §5.2, règle `page-text-v1`).
 *
 * Le texte d'une page est la concaténation des `str` des éléments de `page.getTextContent()` de
 * pdf.js, chacun suivi de `"\n"` s'il porte `hasEOL` : c'est exactement ce que la visionneuse
 * pdf.js (lot L6) reconstruit à partir de la même couche de texte, donc des décalages enregistrés
 * ici désignent les mêmes caractères à l'écran.
 *
 * Bibliothèque : `pdfjs-dist` (Apache-2.0), version épinglée ; aucun rendu, aucune
 * police système, aucun accès réseau.
 *
 * @packageDocumentation
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import * as aiSources from '@biovigil/contracts/ai';

/** Ligne de texte d'une page (décalages UTF-16 dans le texte de la page, fin exclusive). */
export interface PdfLine {
  start: number;
  end: number;
  text: string;
  /** Police de la ligne (`mixed` si plusieurs polices sur la ligne). */
  font: string;
  /** Taille de la police (hauteur des glyphes) la plus grande de la ligne. */
  size: number;
}

/** Page extraite. */
export interface PdfPage {
  /** 1 = première page. */
  pageNumber: number;
  text: string;
  lines: PdfLine[];
}

/** Résultat d'une extraction. */
export interface PdfExtraction {
  pages: PdfPage[];
  /** Méthode et version (`pdfjs-dist@<version>;page-text-v1`). */
  extractor: string;
}

/** Extracteur PDF (doublure possible dans les tests). */
export interface PdfTextExtractor {
  extract(pdf: Uint8Array): Promise<PdfExtraction>;
}

/** Élément de la couche de texte de pdf.js (sous-ensemble utilisé). */
export interface TextItemLike {
  str: string;
  hasEOL?: boolean;
  fontName?: string;
  height?: number;
}

/** Construit le texte d'une page et ses lignes à partir des éléments de pdf.js (fonction pure). */
export function buildPageText(items: readonly TextItemLike[]): { text: string; lines: PdfLine[] } {
  let text = '';
  const lines: PdfLine[] = [];
  let lineStart = 0;
  let fonts = new Map<string, number>();
  let size = 0;
  const closeLine = (end: number) => {
    const raw = text.slice(lineStart, end);
    if (raw.trim() !== '') {
      const font =
        fonts.size === 1 ? ([...fonts.keys()][0] ?? '') : fonts.size === 0 ? '' : 'mixed';
      lines.push({ start: lineStart, end, text: raw, font, size });
    }
    fonts = new Map();
    size = 0;
  };
  for (const item of items) {
    const str = item.str ?? '';
    text += str;
    if (str.trim() !== '') {
      const f = item.fontName ?? '';
      fonts.set(f, (fonts.get(f) ?? 0) + str.length);
      size = Math.max(size, item.height ?? 0);
    }
    if (item.hasEOL) {
      closeLine(text.length);
      text += '\n';
      lineStart = text.length;
    }
  }
  closeLine(text.length);
  return { text, lines };
}

const require = createRequire(import.meta.url);

/** Version installée de pdfjs-dist (traçabilité de l'extraction). */
function pdfjsVersion(): string {
  return (require('pdfjs-dist/package.json') as { version: string }).version;
}

/** Extracteur fondé sur pdfjs-dist (build « legacy », compatible Node). */
export class PdfJsTextExtractor implements PdfTextExtractor {
  async extract(pdf: Uint8Array): Promise<PdfExtraction> {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const standardFontDataUrl =
      path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts') +
      path.sep;
    const task = getDocument({
      // pdf.js transfère (détache) le tampon : on lui passe une copie.
      data: new Uint8Array(pdf),
      standardFontDataUrl,
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: 0,
    });
    try {
      const doc = await task.promise;
      const pages: PdfPage[] = [];
      for (let n = 1; n <= doc.numPages; n += 1) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const items = content.items.filter((i): i is TextItemLike & typeof i => 'str' in i);
        pages.push({ pageNumber: n, ...buildPageText(items) });
        page.cleanup();
      }
      return { pages, extractor: `pdfjs-dist@${pdfjsVersion()};${aiSources.AI_PAGE_TEXT_RULE}` };
    } finally {
      await task.destroy();
    }
  }
}
