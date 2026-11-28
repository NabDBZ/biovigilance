/**
 * Nom de fichier d'un rendu DOCX.
 *
 * Le nom ne contient **jamais** le titre ni aucune donnée libre (risque de PII, Loi 25) : seulement
 * le numéro du document, sa version et la langue du rendu, réduits à `[A-Za-z0-9._-]`.
 *
 * @packageDocumentation
 */
import type { Locale } from '@biovigil/contracts';

const UNSAFE = /[^A-Za-z0-9._-]+/g;

function safe(part: string): string {
  return part.replace(UNSAFE, '_').replace(/^[._]+|[._]+$/g, '') || 'x';
}

/** Ex. `BIO-SOP-PV-001_v1.0_fr.docx`. */
export function docxFileName(input: { number: string; version: string; locale: Locale }): string {
  return `${safe(input.number)}_v${safe(input.version)}_${input.locale}.docx`;
}
