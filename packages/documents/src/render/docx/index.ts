/**
 * Rendu DOCX des documents BioVigil (M0 §10.4, lot M0-26).
 *
 * @packageDocumentation
 */
export {
  BIOMED_ACCENT,
  BIOMED_FONT,
  BIOMED_MONO_FONT,
  BIOMED_WATERMARK_COLOR,
  biomedStyles,
} from './biomed-styles.js';
export {
  BULLET_REFERENCE,
  citationCallText,
  resolveCitationCalls,
  ORDERED_REFERENCE,
  type CitationRendering,
  type CitationStyle,
} from './convert.js';
export { docxFileName } from './file-name.js';
export { docxLabels, formatMessage, LANGUAGE_TAGS, type DocxLabels } from './labels.js';
export {
  FROZEN_STATUSES,
  isFrozen,
  resolveMergeValue,
  type MergeSnapshot,
  type MergeSnapshotEntry,
  type ResolvedMergeValue,
} from './merge-values.js';
export {
  buildDocxDocument,
  DOCX_GENERATOR_VERSION,
  renderDocx,
  renderLocale,
  WATERMARKED_STATUSES,
  type DocxVersionMeta,
  type RenderDocxInput,
  type RenderDocxResult,
} from './render.js';
export {
  BLOCK_NODE_TYPES,
  INLINE_NODE_TYPES,
  MARK_TYPES,
  tiptapDocSchema,
  type TiptapDoc,
  type TiptapMark,
  type TiptapNode,
} from './tiptap-json.js';
