/**
 * Règle d'échéance des étapes de signature (M0 §6.2, registre 04 §2 : `CORE_SIGNATURE_STEP`) et
 * hachage canonique d'une version figée.
 *
 * La déclaration publiée des règles de M0 (`packages/contracts/src/deadlines/m0.ts`) appartient au
 * lot M0-45 ; cette définition en est le reflet, à remplacer par l'import du contrat dès sa
 * publication.
 *
 * @packageDocumentation
 */
import type { DeadlineRuleDef, IsoDate, JsonValue } from '@biovigil/contracts';
import { canonicalJson, sha256Hex } from '../repository/content.js';
import { EASTERN_TIME_ZONE } from '../repository/time.js';

/** Code de la règle d'une étape de signature en attente. */
export const CORE_SIGNATURE_STEP = 'CORE_SIGNATURE_STEP';

/**
 * `CORE_SIGNATURE_STEP` : délai interne de 3 jours civils (paramètre) à compter de la création de
 * l'étape ; rappels J-1 et J0 au signataire ; preuve : signature apposée. L'escalade vers le
 * propriétaire du document (destinataire dynamique) relève du service M0-45.
 */
export const CORE_SIGNATURE_STEP_RULE: DeadlineRuleDef = {
  code: CORE_SIGNATURE_STEP,
  version: 1,
  module: 'm0',
  titleKey: 'deadlines.rules.CORE_SIGNATURE_STEP.title',
  legalBasis: 'interne (M0 §6.2)',
  day0DefinitionKey: 'deadlines.rules.CORE_SIGNATURE_STEP.day0',
  computation: { kind: 'calendar_days', days: 3 },
  holidayPolicy: 'none',
  reminders: [
    { offset: 'P-1D', to: [{ owner: true }] },
    { offset: 'P0D', to: [{ owner: true }] },
  ],
  evidenceKinds: ['document_signed', 'entity_state'],
};

/** Date civile, à l'heure de l'Est, d'un instant (`AAAA-MM-JJ`). */
export function easternDate(at: Date): IsoDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EASTERN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at) as IsoDate;
}

/** Matériau du hachage canonique d'une version (M0 §5.2 : contenu figé + métadonnées). */
export interface VersionHashMaterial {
  documentId: string;
  number: string;
  title: string;
  type: string;
  language: string;
  version: string;
  contentFormat: string;
  content: JsonValue | null;
  mergeSnapshot: JsonValue | null;
  /** SHA-256 du binaire déposé (`contentFormat = binary`). */
  sourceFileSha256: string | null;
}

/** SHA-256 de la forme canonique JCS du matériau (préfixe de schéma `biovigil.version.v1`). */
export function versionHash(material: VersionHashMaterial): string {
  return sha256Hex(
    canonicalJson({ schema: 'biovigil.version.v1', ...material } as unknown as JsonValue),
  );
}
