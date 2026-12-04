/**
 * Éditeur TipTap de M0 (lot M0-30) : extensions MIT, nœud `mergeField`, saut de page, schéma et
 * validation du contenu. Les composants React sont dans `@biovigil/documents/editor/react`.
 *
 * @packageDocumentation
 */
import type { JSONContent } from '@tiptap/core';

/** Contenu JSON TipTap d'un document (`content_ref`, `frozen_content`). */
export type EditorContentJson = JSONContent;

export {
  ALLOWED_LINK_PROTOCOLS,
  createEditorExtensions,
  getEditorSchema,
  isAllowedLink,
  validateEditorContent,
  type EditorContentValidation,
  type EditorExtensionOptions,
} from './extensions.js';
export {
  ALLOW_LOCKED_REMOVAL_META,
  countLockedMergeFields,
  MergeField,
  mergeFieldDisplayText,
  removesLockedMergeField,
  type MergeFieldAttrs,
  type MergeFieldOptions,
  type MergeFieldPreview,
} from './merge-field.js';
export { PageBreak } from './page-break.js';
export {
  BIBLIOGRAPHIC_SOURCE_TYPES,
  Citation,
  CITATION_MARK,
  citationAriaLabel,
  citationAttrsSchema,
  citationLabel,
  citationLabelText,
  findInvalidCitations,
  forEachCitation,
  isBibliographicSourceType,
  listCitations,
  unbracketLabel,
  type CitationAttrs,
  type CitationIssue,
  type CitationLabelInput,
  type CitationOccurrence,
  type CitationOptions,
} from './citation.js';
export { SECTION_ID_PATTERN, SectionId } from './section-id.js';
export { isEditableStatus, usesFrozenMergeValues } from './read-only.js';
export {
  Deletion,
  Insertion,
  TrackChanges,
  listSuggestions,
  resolveAll,
  resolveSuggestion,
  type SuggestionAttrs,
  type SuggestionView,
  type TrackChangesOptions,
} from '../track-changes/index.js';
export { CommentAnchor, commentAnchors } from '../comments/index.js';
