/**
 * Règle d'échéance des étapes de signature (M0 §6.2, registre 04 §2 : `CORE_SIGNATURE_STEP`) et
 * hachage canonique d'une version figée.
 *
 * La règle est celle publiée par le contrat (`packages/contracts/src/deadlines/m0.ts`, lot
 * M0-45) : 3 jours civils (paramètre) à compter de la création de l'étape, rappels J-1 et J0 au
 * signataire, escalade à J0, preuve : signature apposée.
 *
 * @packageDocumentation
 */
import {
  CORE_SIGNATURE_STEP as CORE_SIGNATURE_STEP_DEF,
  type DeadlineRuleDef,
  type IsoDate,
  type JsonValue,
} from '@biovigil/contracts';
import { canonicalJson, sha256Hex } from '../repository/content.js';
import { EASTERN_TIME_ZONE } from '../repository/time.js';

/** Règle `CORE_SIGNATURE_STEP` du contrat. */
export const CORE_SIGNATURE_STEP_RULE: DeadlineRuleDef = CORE_SIGNATURE_STEP_DEF;

/** Code de la règle d'une étape de signature en attente. */
export const CORE_SIGNATURE_STEP = CORE_SIGNATURE_STEP_RULE.code;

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
