/**
 * `@biovigil/documents/editor/ai-draft` — injection du brouillon de l'assistant IA dans le RSA
 * (IA-01 §5.3 point 5, lot L5) et bibliographie de l'annexe 7. Fonctions pures sur le JSON
 * TipTap, utilisables par l'API (port `DraftSink` du lot L4), le travailleur et le navigateur.
 *
 * @packageDocumentation
 */
export {
  AI_ASSISTANT_AUTHOR_ID,
  AiDraftInjectionError,
  aiAssistantAuthor,
  applyAiDraft,
  citationAttrsFor,
  type AiDraftAuthor,
  type AiDraftInjectionErrorCode,
  type ApplyAiDraftOptions,
  type ApplyAiDraftResult,
} from './apply.js';
export {
  applyBibliography,
  BIBLIOGRAPHY_SECTION_ID,
  bibliographicSourceFromAiSource,
  buildBibliography,
  citationNumbering,
  formatVancouver,
  renumberCitations,
  VANCOUVER_MAX_AUTHORS,
  type ApplyBibliographyResult,
  type BibliographicField,
  type BibliographicSource,
  type BibliographyEntry,
} from './bibliography.js';
export { findSectionRange, type SectionRange } from './sections.js';
export {
  BIBLIOGRAPHIC_SOURCE_TYPES,
  CITATION_MARK,
  citationAttrsSchema,
  citationLabel,
  findInvalidCitations,
  listCitations,
  type CitationAttrs,
} from '../core/citation.js';
