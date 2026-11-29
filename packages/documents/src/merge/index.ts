/**
 * Champs fusionnés : registre des fournisseurs, fournisseurs M0 (§10.2), extraction des clés
 * (lot M0-30).
 *
 * @packageDocumentation
 */
export type { MergeSnapshot, MergeSnapshotEntry } from '../render/docx/merge-values.js';
export { collectMergeFieldKeys } from './keys.js';
export {
  createM0MergeFieldProviders,
  DISPLAY_TIME_ZONE,
  formatInstantDate,
  formatIsoDate,
  MERGE_PERSON_ROLES,
  type M0MergeSources,
  type MergeDocumentVersion,
} from './m0-providers.js';
export {
  isMergeFieldKey,
  MergeFieldRegistry,
  namespaceOfKey,
  type MergeFieldDef,
  type MergeFieldView,
  type ResolveMergeFieldsInput,
  type ResolveMergeFieldsResult,
} from './registry.js';
