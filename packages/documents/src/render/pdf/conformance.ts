/**
 * Contrôle de conformité PDF/A-2b **minimal** (M0 §10.4 ; QO-29) par analyse de la structure du
 * PDF (`pdf-lib`) :
 *
 * - métadonnées XMP du catalogue : `pdfaid:part = 2` et `pdfaid:conformance = B` ;
 * - aucun chiffrement (`/Encrypt` absent de la bande-annonce) ;
 * - toutes les polices incorporées (`FontFile`, `FontFile2` ou `FontFile3` dans le descripteur ;
 *   polices composites : descendantes ; Type 3 : glyphes dans le fichier) ;
 * - intention de sortie PDF/A (`/OutputIntents`, `GTS_PDFA1`).
 *
 * Ce contrôle **ne remplace pas** une validation veraPDF (règles ISO 19005-2 complètes : espaces
 * de couleur, transparence, annotations…). veraPDF n'est pas installé dans cet environnement :
 * la validation veraPDF reste à faire en qualification d'installation (IQ) ; le rapport le
 * consigne (`veraPdf: 'not_run'`).
 *
 * @packageDocumentation
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  type PDFObject,
} from 'pdf-lib';
import { PDFA_PROFILE } from './renderer.js';

/** Version du contrôle (inventaire). */
export const PDFA_CHECK_VERSION = 'biovigil-pdfa-check/0.1.0 (pdf-lib 1.17.1)';

/** Police inventoriée. */
export interface PdfFontCheck {
  name: string;
  subtype: string;
  embedded: boolean;
}

/** Rapport de conformité (`document_renditions.conformance_report`). */
export interface PdfAConformanceReport {
  profile: typeof PDFA_PROFILE;
  ok: boolean;
  checks: {
    xmpPresent: boolean;
    pdfaPart: string | null;
    pdfaConformance: string | null;
    notEncrypted: boolean;
    outputIntent: boolean;
    fontsEmbedded: boolean;
  };
  fonts: PdfFontCheck[];
  pageCount: number;
  validator: string;
  /** veraPDF non exécuté : validation complète à faire en IQ. */
  veraPdf: 'not_run';
  problems: string[];
}

function lookup(doc: PDFDocument, obj: PDFObject | undefined): PDFObject | undefined {
  return obj instanceof PDFRef ? doc.context.lookup(obj) : obj;
}

function dictOf(doc: PDFDocument, obj: PDFObject | undefined): PDFDict | undefined {
  const v = lookup(doc, obj);
  if (v instanceof PDFDict) return v;
  if (v instanceof PDFStream) return v.dict;
  return undefined;
}

function nameOf(doc: PDFDocument, obj: PDFObject | undefined): string {
  const v = lookup(doc, obj);
  return v instanceof PDFName ? v.decodeText() : '';
}

function streamText(doc: PDFDocument, obj: PDFObject | undefined): string | null {
  const v = lookup(doc, obj);
  if (v instanceof PDFRawStream) {
    const filter = v.dict.get(PDFName.of('Filter'));
    const bytes = filter ? decodePDFRawStream(v).decode() : v.contents;
    return Buffer.from(bytes).toString('utf8');
  }
  if (v instanceof PDFStream) return Buffer.from(v.getContents()).toString('utf8');
  return null;
}

/** Valeur XMP d'une propriété (`<ns:prop>v</ns:prop>` ou `ns:prop="v"`). */
export function xmpValue(xmp: string, property: string): string | null {
  const esc = property.replace(':', '\\:');
  const element = new RegExp(`<${esc}>\\s*([^<\\s]+)\\s*</${esc}>`).exec(xmp);
  if (element?.[1]) return element[1];
  const attribute = new RegExp(`${esc}\\s*=\\s*["']([^"']+)["']`).exec(xmp);
  return attribute?.[1] ?? null;
}

function descriptorEmbedded(doc: PDFDocument, descriptor: PDFDict | undefined): boolean {
  if (!descriptor) return false;
  return ['FontFile', 'FontFile2', 'FontFile3'].some((k) => descriptor.get(PDFName.of(k)));
}

function checkFont(doc: PDFDocument, font: PDFDict): PdfFontCheck {
  const subtype = nameOf(doc, font.get(PDFName.of('Subtype')));
  const name = nameOf(doc, font.get(PDFName.of('BaseFont'))) || '(sans nom)';
  if (subtype === 'Type3') return { name, subtype, embedded: true };
  if (subtype === 'Type0') {
    const descendants = lookup(doc, font.get(PDFName.of('DescendantFonts')));
    const first = descendants instanceof PDFArray ? dictOf(doc, descendants.get(0)) : undefined;
    const embedded = first
      ? descriptorEmbedded(doc, dictOf(doc, first.get(PDFName.of('FontDescriptor'))))
      : false;
    return { name, subtype, embedded };
  }
  return {
    name,
    subtype,
    embedded: descriptorEmbedded(doc, dictOf(doc, font.get(PDFName.of('FontDescriptor')))),
  };
}

/** Contrôle minimal de conformité PDF/A-2b. */
export async function checkPdfAConformance(bytes: Uint8Array): Promise<PdfAConformanceReport> {
  const problems: string[] = [];
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const encrypted = /encrypt/i.test(String((error as Error)?.message));
    return {
      profile: PDFA_PROFILE,
      ok: false,
      checks: {
        xmpPresent: false,
        pdfaPart: null,
        pdfaConformance: null,
        notEncrypted: !encrypted,
        outputIntent: false,
        fontsEmbedded: false,
      },
      fonts: [],
      pageCount: 0,
      validator: PDFA_CHECK_VERSION,
      veraPdf: 'not_run',
      problems: [encrypted ? 'encrypted' : 'unreadable'],
    };
  }
  const notEncrypted = !doc.context.trailerInfo.Encrypt && !doc.isEncrypted;
  if (!notEncrypted) problems.push('encrypted');
  const xmp = streamText(doc, doc.catalog.get(PDFName.of('Metadata')));
  const pdfaPart = xmp ? xmpValue(xmp, 'pdfaid:part') : null;
  const pdfaConformance = xmp ? xmpValue(xmp, 'pdfaid:conformance') : null;
  if (!xmp) problems.push('xmp_missing');
  if (pdfaPart !== '2') problems.push('pdfaid_part');
  if (pdfaConformance?.toUpperCase() !== 'B') problems.push('pdfaid_conformance');
  const intents = lookup(doc, doc.catalog.get(PDFName.of('OutputIntents')));
  let outputIntent = false;
  if (intents instanceof PDFArray) {
    for (let i = 0; i < intents.size(); i++) {
      const d = dictOf(doc, intents.get(i));
      if (d && nameOf(doc, d.get(PDFName.of('S'))) === 'GTS_PDFA1') outputIntent = true;
    }
  }
  if (!outputIntent) problems.push('output_intent_missing');
  const fonts: PdfFontCheck[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : undefined;
    if (!dict || nameOf(doc, dict.get(PDFName.of('Type'))) !== 'Font') continue;
    const subtype = nameOf(doc, dict.get(PDFName.of('Subtype')));
    // Les polices descendantes (CIDFont) sont contrôlées par leur police composite.
    if (subtype === 'CIDFontType0' || subtype === 'CIDFontType2') continue;
    fonts.push(checkFont(doc, dict));
  }
  const fontsEmbedded = fonts.every((f) => f.embedded);
  if (!fontsEmbedded) problems.push('font_not_embedded');
  return {
    profile: PDFA_PROFILE,
    ok: problems.length === 0,
    checks: {
      xmpPresent: Boolean(xmp),
      pdfaPart,
      pdfaConformance,
      notEncrypted,
      outputIntent,
      fontsEmbedded,
    },
    fonts,
    pageCount: doc.getPageCount(),
    validator: PDFA_CHECK_VERSION,
    veraPdf: 'not_run',
    problems,
  };
}

/** Nombre de pages d'un PDF. */
export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getPageCount();
}
