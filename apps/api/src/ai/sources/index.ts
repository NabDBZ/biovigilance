/**
 * Sources et passages traçables de la rédaction assistée du RSA (IA-01 lot L3).
 *
 * @packageDocumentation
 */
export { AI_SOURCES_SERVICE, AiSourcesController, AiSourcesModule } from './ai-sources.module.js';
export type { AiSourcesModuleOptions } from './ai-sources.module.js';
export { AI_SOURCES_CONFIG } from './config/sources.config.js';
export type { AiSourcesConfig } from './config/sources.config.js';
export { PdfJsTextExtractor, buildPageText } from './extract/pdf-text.js';
export type { PdfExtraction, PdfPage, PdfTextExtractor } from './extract/pdf-text.js';
export { AiSourcesService, sha256 } from './ingestion.service.js';
export type { AiSourcesPlatform, SourceDraft } from './ingestion.service.js';
export { splitMonograph } from './split/monograph.js';
export { splitAbstract, splitNotice } from './split/text-sources.js';
export { PrismaAiSourceStore } from './store.js';
export type { AiSourceStore } from './store.js';
