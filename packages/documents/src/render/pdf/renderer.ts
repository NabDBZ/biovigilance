/**
 * Moteur de conversion DOCX → PDF/A (M0 §10.4, §11 ; QO-29 : PDF/A-2b, polices incorporées, sans
 * chiffrement). Deux implémentations derrière la même interface :
 *
 * - {@link GotenbergPdfRenderer} (production : service interne, route LibreOffice, `pdfa`) ;
 * - {@link LibreOfficePdfRenderer} (développement : `soffice --headless` local).
 *
 * @packageDocumentation
 */

/** Profil PDF/A produit et contrôlé (QO-29, valeur prudente). */
export const PDFA_PROFILE = 'PDF/A-2b';

/** Entrée d'une conversion. */
export interface PdfConversionInput {
  /** Octets DOCX (rendu M0-26). */
  docx: Uint8Array;
  /** Nom de fichier sans PII (ex. `BIO-SOP-PV-001_v1.0.docx`). */
  fileName: string;
}

/** Moteur de conversion DOCX → PDF/A-2b. */
export interface PdfRenderer {
  /** Nom du moteur (`gotenberg`, `libreoffice`). */
  readonly name: string;
  /** Version du moteur, pour l'inventaire (`document_renditions.generator_version`, REQ-M0-003). */
  version(): Promise<string>;
  /** Convertit en PDF/A-2b ; lève `PdfRenderError` en cas d'échec. */
  convertDocxToPdfA(input: PdfConversionInput): Promise<Uint8Array>;
}

/** Échec de conversion (sans contenu du document dans le message). */
export class PdfRenderError extends Error {
  constructor(
    readonly code: 'timeout' | 'engine_failed' | 'bad_output' | 'unavailable',
    message: string,
    /** Échec durable : inutile de réessayer. */
    readonly permanent = false,
  ) {
    super(message);
    this.name = 'PdfRenderError';
  }
}

/** Nom de fichier sûr pour un moteur (lettres, chiffres, `._-`). */
export function safeFileName(name: string, extension: string): string {
  const base = name
    .replace(/\.[A-Za-z0-9]+$/, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .slice(0, 100);
  return `${base || 'document'}.${extension}`;
}
