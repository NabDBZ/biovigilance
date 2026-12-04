/**
 * `@biovigil/contracts/ai` — contrats de la rédaction assistée par IA du RSA (IA-01, lot L1) :
 * sections du gabarit `TPL-M2-ASR-HC`, permissions `m2.ai_draft.*`, type de tâche
 * `m2.ai_draft_review`, indicateur `ai.asr_drafting.enabled` et paramètres `ai.*`, paquet d'entrée
 * (liste blanche) et sortie structurée par section.
 *
 * @packageDocumentation
 */
export * from './sections.js';
export * from './permissions.js';
export * from './config.js';
export * from './drafting.js';
