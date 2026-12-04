/**
 * Notice bibliographique normalisée, commune aux analyseurs (XML PubMed, RIS, CSV, XML Embase)
 * et au dédoublonnage. Métadonnées bibliographiques publiques ; aucune donnée de patient.
 *
 * @packageDocumentation
 */
import type { JsonValue } from '@biovigil/contracts';
import type { ArticleAuthor } from '../store/model.js';

/** Notice normalisée. */
export interface ParsedRecord {
  pmid?: string;
  doi?: string;
  embasePui?: string;
  title: string;
  abstract?: string;
  authors: ArticleAuthor[];
  journal?: string;
  /** Abréviation NLM de la revue (PubMed `ISOAbbreviation`, sinon `MedlineTA`). */
  journalAbbrev?: string;
  pubYear?: number;
  pubDate?: string;
  /** Volume, numéro et pages tels que publiés (bibliographie Vancouver de l'annexe 7 du RSA). */
  volume?: string;
  issue?: string;
  pages?: string;
  language?: string;
  publicationTypes: string[];
  retracted: boolean;
  isConferenceAbstract: boolean;
  /** Notice telle que reçue (conservée par `M3ArticleHit.rawRecord`). */
  raw: JsonValue;
}

/** Types de publication signalant une rétractation (PubMed). */
export const RETRACTION_TYPES = ['Retracted Publication', 'Retraction of Publication'];

/** Types signalant un résumé de congrès. */
export const CONFERENCE_TYPES = [
  'Congress',
  'Meeting Abstract',
  'Conference Abstract',
  'Conference Paper',
];

/** Année (4 chiffres) d'une date telle que publiée. */
export function yearOf(s: string | undefined): number | undefined {
  const m = s ? /(\d{4})/.exec(s) : null;
  return m ? Number(m[1]) : undefined;
}
