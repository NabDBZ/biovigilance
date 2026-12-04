/**
 * Pipeline de génération de la rédaction assistée du RSA (IA-01 lot L4).
 *
 * @packageDocumentation
 */
export {
  AI_DRAFTING_SERVICE,
  AI_DRAFT_SINK,
  AiDraftingController,
  AiDraftingModule,
  aiDraftServiceContext,
} from './ai-drafting.module.js';
export type { AiDraftingModuleOptions } from './ai-drafting.module.js';
export { DRAFTING_CONFIG } from './config/drafting.config.js';
export type {
  DraftingConfig,
  SectionSelectionDef,
  SelectionRule,
} from './config/drafting.config.js';
export { validateDraftingConfig } from './config/validate.js';
export { AiDraftingService } from './drafting.service.js';
export type { DraftingDeps, DraftingPlatform } from './drafting.service.js';
export { NoopDraftSink } from './ports.js';
export type {
  AiDraftSourceRepository,
  AiReportReader,
  DraftSink,
  DraftSinkAggregate,
  DraftSinkInput,
  DraftSinkPassage,
} from './ports.js';
export { ACTIVE_PROMPT_VERSION, PROMPT_VERSIONS, resolvePrompts } from './prompts/index.js';
export { verifySection, verifySentence } from './verifier/verifier.js';
