/**
 * Contrôles PDF (lot M6-09 ; REQ-M6-017 : « les règles PDF B01 à B49 s'appliquent : protection,
 * signets, JavaScript, pièces jointes, texte non interrogeable » ; profil PDF/A prudent QO-29).
 *
 * Le détail des règles B01 à B49 n'a pas été lu (QO-27) : les contrôles portent donc des codes
 * **BioVigil** (`BV-PDF-*`) et citent la famille B01-B49 ; la correspondance exacte attend le
 * flag `m6.pdf.hc_mapping_confirmed`. Gravités prudentes : protection, JavaScript et pièces
 * jointes en erreur (cités nommément) ; signets absents au-delà de 10 pages et texte non
 * interrogeable en avertissement à justifier (seuil des signets : lot M6-09).
 *
 * Mise en œuvre : analyseur lexical léger (en-tête, dictionnaires, flux `FlateDecode` décompressés
 * pour y chercher les mêmes clés), derrière l'interface {@link PdfInspector} ; un moteur complet
 * (ex. veraPDF) pourra la remplacer après qualification.
 *
 * @packageDocumentation
 */
import { inflateSync } from 'node:zlib';
import { clipPath, type RuleDef, type RuleFinding } from '../finding.js';

/** Version du jeu de contrôles PDF BioVigil. */
export const PDF_RULESET_VERSION = 'bv-1';

/** Seuil de pages au-delà duquel des signets sont attendus (lot M6-09). */
export const PDF_BOOKMARKS_MIN_PAGES = 10;

/** Caractéristiques d'un PDF. */
export interface PdfInfo {
  isPdf: boolean;
  version?: string;
  pageCount: number;
  encrypted: boolean;
  hasJavaScript: boolean;
  hasAttachments: boolean;
  hasBookmarks: boolean;
  /** Présence de polices (texte) ; faux si le document ne contient que des images. */
  isSearchable: boolean;
}

/** Inspecteur de PDF (interface du moteur). */
export interface PdfInspector {
  inspect(bytes: Uint8Array): PdfInfo;
}

const SRC = 'Règles non-eCTD v5.3, PDF B01 à B49 (correspondance à confirmer, QO-27)';

/** Catalogue des contrôles PDF. */
export const PDF_CATALOGUE: readonly RuleDef[] = [
  {
    code: 'BV-PDF-HEADER',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_not_pdf',
  },
  {
    code: 'BV-PDF-ENCRYPTED',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_encrypted',
  },
  {
    code: 'BV-PDF-JAVASCRIPT',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_javascript',
  },
  {
    code: 'BV-PDF-ATTACHMENT',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_attachment',
  },
  {
    code: 'BV-PDF-BOOKMARKS',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_bookmarks',
  },
  {
    code: 'BV-PDF-UNPARSED',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_structure_unparsed',
  },
  {
    code: 'BV-PDF-SEARCHABLE',
    source: SRC,
    status: 'to_confirm',
    messageKey: 'm6.findings.pdf_not_searchable',
  },
];

/** Texte analysable : le fichier brut puis chaque flux `FlateDecode` décompressé. */
function scanText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const parts = [raw];
  const re = /\/FlateDecode[\s\S]{0,200}?stream\r?\n/g;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    try {
      parts.push(inflateSync(Buffer.from(raw.slice(start, end), 'latin1')).toString('latin1'));
    } catch {
      // flux non décompressable : ignoré (le brut est déjà analysé)
    }
  }
  return parts.join('\n');
}

/** Inspecteur lexical par défaut. */
export const lexicalPdfInspector: PdfInspector = {
  inspect(bytes) {
    const head = Buffer.from(bytes.subarray(0, 1024)).toString('latin1');
    const m = /%PDF-(\d\.\d)/.exec(head);
    const text = scanText(bytes);
    const pageCount = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
    return {
      isPdf: Boolean(m),
      ...(m?.[1] ? { version: m[1] } : {}),
      pageCount,
      encrypted: /\/Encrypt\b/.test(text),
      hasJavaScript: /\/(JavaScript|JS)\b/.test(text),
      hasAttachments: /\/(EmbeddedFiles|FileAttachment)\b/.test(text),
      hasBookmarks:
        /\/Outlines\b[\s\S]*?\/First\b/.test(text) ||
        /\/Type\s*\/Outlines[\s\S]*?\/Count\s*[1-9]/.test(text),
      isSearchable: /\/Font\b/.test(text),
    };
  },
};

/** Inspecte un PDF (inspecteur par défaut). */
export function inspectPdf(
  bytes: Uint8Array,
  inspector: PdfInspector = lexicalPdfInspector,
): PdfInfo {
  return inspector.inspect(bytes);
}

/** Contrôles PDF d'un fichier. */
export function validatePdf(path: string, info: PdfInfo): RuleFinding[] {
  const out: RuleFinding[] = [];
  const add = (
    ruleCode: string,
    severity: RuleFinding['severity'],
    key: string,
    params?: RuleFinding['messageParams'],
  ) =>
    out.push({
      ruleCode,
      severity,
      filePath: clipPath(path),
      messageKey: `m6.findings.${key}`,
      messageParams: { hcRef: 'B01-B49', ...(params ?? {}) },
    });
  if (!info.isPdf) {
    add('BV-PDF-HEADER', 'error', 'pdf_not_pdf');
    return out;
  }
  if (info.encrypted) add('BV-PDF-ENCRYPTED', 'error', 'pdf_encrypted');
  if (info.hasJavaScript) add('BV-PDF-JAVASCRIPT', 'error', 'pdf_javascript');
  if (info.hasAttachments) add('BV-PDF-ATTACHMENT', 'error', 'pdf_attachment');
  if (info.pageCount === 0) {
    // Structure illisible par l'analyseur lexical (flux d'objets, PDF incomplet) : signets et
    // texte non concluants ; le rendu PDF/A de M0 (QO-29) reste le contrôle de référence.
    add('BV-PDF-UNPARSED', 'info', 'pdf_structure_unparsed');
    return out;
  }
  if (info.pageCount > PDF_BOOKMARKS_MIN_PAGES && !info.hasBookmarks) {
    add('BV-PDF-BOOKMARKS', 'warning', 'pdf_bookmarks', { pages: info.pageCount });
  }
  if (!info.isSearchable) add('BV-PDF-SEARCHABLE', 'warning', 'pdf_not_searchable');
  return out;
}
