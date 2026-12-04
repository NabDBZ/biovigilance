/**
 * `@biovigil/contracts/ai` — contrats de la rédaction assistée par IA du RSA (IA-01, lot L1) :
 * sections du gabarit `TPL-M2-ASR-HC`, permissions `m2.ai_draft.*`, type de tâche
 * `m2.ai_draft_review`, indicateur `m2.ai.asr_drafting.enabled` et paramètres `m2.ai.*`, paquet d'entrée
 * (liste blanche) et sortie structurée par section ; sources et passages traçables (lot L3) ; API et
 * persistance du pipeline de génération (lot L4) ; relecture, QA et barrière avant la revue (lot L7).
 *
 * @packageDocumentation
 */
export * from './sections.js';
export * from './permissions.js';
export * from './config.js';
export * from './drafting.js';
export * from './sources.js';
export * from './drafting-api.js';
export * from './review-api.js';
