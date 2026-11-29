/**
 * Libellés du rendu DOCX (en-tête, pied de page, filigrane), tirés de `@biovigil/i18n`
 * (`core.documents.*`) : le document sort dans la langue choisie (CLAUDE.md §2 « Langues »).
 *
 * @packageDocumentation
 */
import type { DocumentVersionStatus, Locale } from '@biovigil/contracts';
import { messages } from '@biovigil/i18n';

/** Étiquette de langue BCP 47 écrite dans `w:lang` (français et anglais du Canada). */
export const LANGUAGE_TAGS: Readonly<Record<Locale, string>> = { fr: 'fr-CA', en: 'en-CA' };

/** Remplace les paramètres `{nom}` d'un message (messages sans pluriel). */
export function formatMessage(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole);
}

/** Libellés résolus pour une langue. */
export interface DocxLabels {
  header(params: { number: string; version: string; status: DocumentVersionStatus }): string;
  page: string;
  of: string;
  watermark: string;
  status(status: DocumentVersionStatus): string;
}

/** Libellés du rendu dans la langue donnée. */
export function docxLabels(locale: Locale): DocxLabels {
  const m = messages[locale].core.documents;
  const status = (s: DocumentVersionStatus) => m.versionStatus[s];
  return {
    header: ({ number, version, status: s }) =>
      formatMessage(m.docx.header, { number, version, status: status(s) }),
    page: m.docx.page,
    of: m.docx.of,
    watermark: m.docx.watermark,
    status,
  };
}
