/**
 * Types d'entités du dépôt documentaire (registre `EntityTypeRegistry`, M0 §5.1), à déclarer dans
 * le manifeste de M0. Aucune PII dans les états audités (identifiants, codes, empreintes) : le
 * contenu d'une version n'est jamais copié dans l'audit, seule son empreinte l'est.
 *
 * @packageDocumentation
 */
import type { EntityTypeDef, UUID } from '@biovigil/contracts';

const def = (type: string, url: (id: UUID) => string, searchable = false): EntityTypeDef => ({
  module: 'm0',
  type,
  labelKey: `entities.m0.${type}`,
  regulated: true,
  piiPaths: [],
  // La classe effective d'un document est la sienne (`documents.retention_class_code`).
  retentionClass: 'DOCUMENT_CLASS',
  urlPath: url,
  searchable,
});

/** Type d'entité d'un document. */
export const DOCUMENT_ENTITY_TYPE = 'document';
/** Type d'entité d'une version de document. */
export const DOCUMENT_VERSION_ENTITY_TYPE = 'document_version';
/** Type d'entité d'une étape de signature. */
export const SIGNATURE_STEP_ENTITY_TYPE = 'signature_step';
/** Type d'entité d'une signature. */
export const SIGNATURE_ENTITY_TYPE = 'signature';
/** Type d'entité d'un rendu (DOCX, PDF/A). */
export const DOCUMENT_RENDITION_ENTITY_TYPE = 'document_rendition';

/** Types d'entités documentaires de M0. */
export const DOCUMENT_ENTITY_TYPES: readonly EntityTypeDef[] = [
  def(DOCUMENT_ENTITY_TYPE, (id) => `/documents/${id}`, true),
  def(DOCUMENT_VERSION_ENTITY_TYPE, (id) => `/documents/versions/${id}`),
  def(SIGNATURE_STEP_ENTITY_TYPE, (id) => `/documents/signature-steps/${id}`),
  def(SIGNATURE_ENTITY_TYPE, (id) => `/esign/signatures/${id}`),
  def(DOCUMENT_RENDITION_ENTITY_TYPE, (id) => `/documents/renditions/${id}`),
];
