/**
 * Visionneuse de sources et panneau Sources de la rédaction assistée du RSA (IA-01 §6, lot L6).
 * Composants autonomes montés par l'écran de revue (lot L7).
 *
 * @packageDocumentation
 */
export { AiSourcesPanel, type AiSourcesPanelProps } from './sources-panel';
export {
  AiSourceViewer,
  PageTextView,
  SectionTrailView,
  type AiSourceViewerProps,
} from './source-viewer';
export {
  useCitationOpener,
  type CitationOpener,
  type CitationOpenerOptions,
} from './use-citation-opener';
export {
  aiSourceFileUrl,
  clearPassageCache,
  defaultPdfLocator,
  fetchPassageDetail,
  loadPassageDetail,
  m3CopyViewUrl,
  type PassageLoader,
  type PdfLocator,
} from './api';
export {
  buildSectionTrail,
  checkCitationIntegrity,
  groupCitations,
  SOURCE_GROUPS,
  type CitedSource,
  type CitedSourceGroup,
  type IntegrityResult,
  type SourceGroupKey,
} from './model';
