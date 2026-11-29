/**
 * Champs PII de M1 (`M1_cas_individuels.md` §5, `M1_ENTITY_TYPES.piiPaths`) : chiffrés au repos
 * (`PiiCrypto.encrypt`, colonnes `Bytes`), masqués par défaut, exclus des journaux, des événements et
 * des messages d'erreur. Les index aveugles (`*Hmac`) servent seulement à la détection des doublons.
 *
 * Portée de chiffrement : le **cas** (`icsr_case`) pour les tables cliniques, afin qu'une nouvelle
 * version (copie à l'écriture) recopie le chiffré sans le déchiffrer, et que l'effacement
 * cryptographique d'un cas couvre toutes ses versions ; l'intake (`icsr_intake`) pour son texte libre.
 *
 * @packageDocumentation
 */
import type { EntityRef, PiiMaskKind, UUID } from '@biovigil/contracts';

/** Champs PII d'un déclarant (C.2.r). */
export const REPORTER_PII_FIELDS = [
  'title',
  'givenName',
  'familyName',
  'street',
  'postcode',
  'phone',
  'email',
] as const;
/** Champ PII d'un déclarant. */
export type ReporterPiiField = (typeof REPORTER_PII_FIELDS)[number];

/** Champs PII du patient (D). `recordNumbers` et `parent` sont des JSON chiffrés. */
export const PATIENT_PII_FIELDS = [
  'initials',
  'recordNumbers',
  'birthDate',
  'lastMenstrualDate',
  'deathDate',
  'parent',
] as const;
/** Champ PII du patient. */
export type PatientPiiField = (typeof PATIENT_PII_FIELDS)[number];

/** Champs PII d'un intake. */
export const INTAKE_PII_FIELDS = ['summaryFree'] as const;

/** Type de masque d'affichage de chaque champ PII. */
export const PII_MASK_KIND: Readonly<Record<ReporterPiiField | PatientPiiField, PiiMaskKind>> = {
  title: 'name',
  givenName: 'name',
  familyName: 'name',
  street: 'contact',
  postcode: 'contact',
  phone: 'contact',
  email: 'contact',
  initials: 'initials',
  recordNumbers: 'name',
  birthDate: 'dob',
  lastMenstrualDate: 'dob',
  deathDate: 'dob',
  parent: 'name',
};

/** Champs d'index aveugle (nom du champ passé à `PiiCrypto.blindIndex`, poivre propre à M1). */
export const BLIND_INDEX_FIELDS = {
  reporterName: 'm1.reporter.name',
  patientInitials: 'm1.patient.initials',
  patientBirthDate: 'm1.patient.birth_date',
} as const;

/** Portée de chiffrement des tables cliniques : le cas. */
export function caseScope(caseId: UUID): EntityRef {
  return { module: 'm1', type: 'icsr_case', id: caseId };
}

/** Portée de chiffrement d'un intake. */
export function intakeScope(intakeId: UUID): EntityRef {
  return { module: 'm1', type: 'icsr_intake', id: intakeId };
}

/** Marqueur d'audit d'un champ PII modifié (spec §12 : la PII n'apparaît jamais en clair). */
export const PII_CHANGED_MARKER = '«pii:changed»';
