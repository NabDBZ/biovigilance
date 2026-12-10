/**
 * Manifeste de M0 (socle) assemblé par l'API : types d'entités audités des paquets du socle
 * (fichiers, identité, référentiels, documents, signatures, tâches), règles d'échéance `CORE_*`
 * (registre 04 §2, `packages/contracts/src/deadlines/m0.ts`), événements `core.*`, types de
 * tâches et gabarits de notification de M0. Les permissions de M0 viennent du catalogue (`CORE_PERMISSIONS`), pas du
 * manifeste.
 *
 * Un même type déclaré par deux paquets n'est gardé qu'une fois : celui du paquet propriétaire
 * (ex. `signature` de `@biovigil/esign`, dont le dépôt documentaire portait une copie).
 *
 * @packageDocumentation
 */
import {
  CORE_DEADLINE_RULES,
  CORE_EVENTS,
  CORE_SIGNATURE_STEP,
  type DeadlineRuleDef,
  defineManifest,
  type BiovigilModuleManifest,
  type EntityTypeDef,
  type NotificationTemplateDef,
  type UUID,
} from '@biovigil/contracts';
import { ATTACHMENT_ENTITY_TYPE, STORED_FILE_ENTITY_TYPE } from '@biovigil/documents/storage';
import { DOCUMENT_ENTITY_TYPES } from '@biovigil/documents/repository';
import { DEADLINE_ENTITY_TYPES } from '@biovigil/deadlines';
import { ESIGN_ENTITY_TYPES } from '@biovigil/esign';
import { CORE_NOTIFICATION_TEMPLATES } from '@biovigil/notifications';
import { IDENTITY_ENTITY_TYPES } from '@biovigil/identity/authz';
import { CORE_TASK_TYPES, TASK_ENTITY_TYPES } from '@biovigil/tasks';
import { REFERENTIAL_ENTITY_TYPES } from '../referentials/entity-types.js';

/** Plage des contrats attendue par le manifeste de M0. */
export const M0_CONTRACTS_RANGE = '^0.3.0';

/** Types d'entités sans doublon (`module:type`) : la première déclaration l'emporte. */
export function uniqueEntityTypes(defs: readonly EntityTypeDef[]): EntityTypeDef[] {
  const seen = new Map<string, EntityTypeDef>();
  for (const d of defs) {
    const key = `${d.module}:${d.type}`;
    if (!seen.has(key)) seen.set(key, d);
  }
  return [...seen.values()];
}

const m0 = (
  type: string,
  opts: { piiPaths?: string[]; retentionClass: string; url: (id: UUID) => string },
): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: true,
  piiPaths: opts.piiPaths ?? [],
  retentionClass: opts.retentionClass,
  urlPath: opts.url,
  searchable: false,
});

/**
 * Types d'entités de M0 connus de la piste d'audit : signatures (M0-25), fichiers stockés,
 * utilisateurs (nom et courriel PII, Loi 25), référentiels (M0-42, dont les personnes), tâches
 * (M0-46), échéances (M0-45), attributions de rôles, documents, versions, étapes de signature et rendus.
 */
export const M0_ENTITY_TYPES: readonly EntityTypeDef[] = uniqueEntityTypes([
  // Les paquets propriétaires d'abord.
  ...ESIGN_ENTITY_TYPES,
  ...REFERENTIAL_ENTITY_TYPES,
  ...TASK_ENTITY_TYPES,
  ...DEADLINE_ENTITY_TYPES,
  m0(STORED_FILE_ENTITY_TYPE, { retentionClass: 'CORE_FILES', url: (id) => `/files/${id}` }),
  // Pièces jointes (`attachments`, A8) : rattachement d'un fichier à un enregistrement.
  m0(ATTACHMENT_ENTITY_TYPE, { retentionClass: 'CORE_FILES', url: () => '/files' }),
  m0('user', {
    piiPaths: ['displayName', 'email'],
    retentionClass: 'CORE_ACCESS_RECORDS',
    url: (id) => `/admin/users/${id}`,
  }),
  ...IDENTITY_ENTITY_TYPES,
  ...DOCUMENT_ENTITY_TYPES,
  // Trace des recherches réglementaires (DC-M3-03) : preuve de veille, conservation PV.
  m0('search_record', { retentionClass: 'PV_RECORDS_25Y', url: () => '/search-records' }),
  // Sessions d'inspection (M0-22).
  m0('inspection_session', {
    retentionClass: 'CORE_AUDIT_TRAIL',
    url: (id) => `/inspection/${id}`,
  }),
  // Conservation et paquets (M0-28, M0-29).
  m0('legal_hold', { retentionClass: 'CORE_RECORDS', url: () => '/admin/retention' }),
  m0('disposal_request', {
    retentionClass: 'CORE_RECORDS',
    url: (id) => `/admin/retention?disposal=${id}`,
  }),
  m0('package', { retentionClass: 'CORE_RECORDS', url: () => '/documents' }),
  // Import de la documentation antérieure (M0-36 à M0-39) : le nom d'origine peut être une PII.
  m0('import_batch', { retentionClass: 'CORE_RECORDS', url: (id) => `/imports/${id}` }),
  m0('import_item', {
    piiPaths: ['originalFilename'],
    retentionClass: 'CORE_RECORDS',
    url: (id) => `/imports?item=${id}`,
  }),
  // Commentaires (M0-31) : texte libre traité comme PII (chiffré dans l'audit).
  m0('document_comment', {
    piiPaths: ['body'],
    retentionClass: 'DOCUMENT_CLASS',
    url: (id) => `/documents?comment=${id}`,
  }),
]);

/**
 * Règles `CORE_*` du contrat (`CORE_DEADLINE_RULES`). Écart provisoire : `CORE_SIGNATURE_STEP`
 * accepte aussi la preuve `entity_state`, avec laquelle le cycle de vie documentaire (M0-24)
 * clôt l'échéance d'une étape remise à zéro par un rejet, un retrait ou un échec de rendu (la
 * version repasse en brouillon ; sans elle, l'échéance resterait ouverte et serait escaladée à
 * tort). Demande de contrat `2026-11-29-m0-signature-step-preuve`.
 */
export const M0_DEADLINE_RULES: readonly DeadlineRuleDef[] = CORE_DEADLINE_RULES.map((rule) =>
  rule.code === CORE_SIGNATURE_STEP.code && !rule.evidenceKinds.includes('entity_state')
    ? { ...rule, evidenceKinds: [...rule.evidenceKinds, 'entity_state'] }
    : rule,
);

/** Signal Loi 25 au responsable de la protection des RP (aucune PII : code du signal et comptes). */
export const CORE_PRIVACY_SIGNAL: NotificationTemplateDef = {
  code: 'core.privacy_signal',
  module: 'm0',
  channels: ['in_app', 'email'],
  params: { signal: 'enum', count: 'count', window: 'count' },
  subjectKey: 'core.notifications.templates.privacy_signal.subject',
  bodyKey: 'core.notifications.templates.privacy_signal.body',
};

/** Manifeste de M0. */
export const M0_MANIFEST: BiovigilModuleManifest = defineManifest({
  module: 'm0',
  contractsVersion: M0_CONTRACTS_RANGE,
  permissions: [],
  entityTypes: [...M0_ENTITY_TYPES],
  deadlineRules: [...M0_DEADLINE_RULES],
  events: [...CORE_EVENTS],
  taskTypes: [...CORE_TASK_TYPES],
  notificationTemplates: [...CORE_NOTIFICATION_TEMPLATES, CORE_PRIVACY_SIGNAL],
});
