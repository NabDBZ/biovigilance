/**
 * Énumérations de M3 (veille bibliographique), transcrites du modèle de données
 * `M3_veille_bibliographique.md` §5 (valeurs des `enum` Prisma). Partagées par l'API, le
 * travailleur et les événements `literature.*`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Champ de date d'une exécution (`M3LitRun.dateField`, chaîne documentée). */
export const M3_RUN_DATE_FIELDS = ['edat', 'entry_date'] as const;
/** Champ de date d'une exécution. */
export type M3RunDateField = (typeof M3_RUN_DATE_FIELDS)[number];
/** Schéma d'un {@link M3RunDateField}. */
export const m3RunDateFieldSchema = z.enum(M3_RUN_DATE_FIELDS);

/** Clé de dédoublonnage retenue (`M3ArticleHit.matchedBy`, §3.3). */
export const M3_MATCHED_BY = ['pmid', 'doi', 'pui', 'fingerprint', 'trigram'] as const;
/** Clé de dédoublonnage. */
export type M3MatchedBy = (typeof M3_MATCHED_BY)[number];
/** Schéma d'un {@link M3MatchedBy}. */
export const m3MatchedBySchema = z.enum(M3_MATCHED_BY);

/** `M3SourceCode`. */
export const M3_SOURCE_CODES = [
  'pubmed',
  'embase',
  'local_journal',
  'conference',
  'licensor_feed',
  'other',
] as const;
/** Valeur de `M3SourceCode`. */
export type M3SourceCode = (typeof M3_SOURCE_CODES)[number];
/** Schéma de `M3SourceCode`. */
export const m3SourceCodeSchema = z.enum(M3_SOURCE_CODES);

/** `M3AccessMode`. */
export const M3_ACCESS_MODES = ['api', 'manual_import', 'manual_review'] as const;
/** Valeur de `M3AccessMode`. */
export type M3AccessMode = (typeof M3_ACCESS_MODES)[number];
/** Schéma de `M3AccessMode`. */
export const m3AccessModeSchema = z.enum(M3_ACCESS_MODES);

/** `M3StrategyStatus`. */
export const M3_STRATEGY_STATUSES = [
  'draft',
  'in_review',
  'approved',
  'active',
  'retired',
] as const;
/** Valeur de `M3StrategyStatus`. */
export type M3StrategyStatus = (typeof M3_STRATEGY_STATUSES)[number];
/** Schéma de `M3StrategyStatus`. */
export const m3StrategyStatusSchema = z.enum(M3_STRATEGY_STATUSES);

/** `M3TermCategory`. */
export const M3_TERM_CATEGORIES = [
  'inn',
  'indexed_term',
  'synonym',
  'chemical_name',
  'metabolite',
  'brand_name',
  'alternative_name',
  'drug_class',
  'special_situation',
] as const;
/** Valeur de `M3TermCategory`. */
export type M3TermCategory = (typeof M3_TERM_CATEGORIES)[number];
/** Schéma de `M3TermCategory`. */
export const m3TermCategorySchema = z.enum(M3_TERM_CATEGORIES);

/** `M3RunStatus`. */
export const M3_RUN_STATUSES = [
  'scheduled',
  'running',
  'completed',
  'failed',
  'manual_pending',
  'cancelled',
] as const;
/** Valeur de `M3RunStatus`. */
export type M3RunStatus = (typeof M3_RUN_STATUSES)[number];
/** Schéma de `M3RunStatus`. */
export const m3RunStatusSchema = z.enum(M3_RUN_STATUSES);

/** `M3DedupeStatus`. */
export const M3_DEDUPE_STATUSES = [
  'new',
  'duplicate_in_run',
  'duplicate_prior',
  'updated_prior',
] as const;
/** Valeur de `M3DedupeStatus`. */
export type M3DedupeStatus = (typeof M3_DEDUPE_STATUSES)[number];
/** Schéma de `M3DedupeStatus`. */
export const m3DedupeStatusSchema = z.enum(M3_DEDUPE_STATUSES);

/** `M3ScreenLevel`. */
export const M3_SCREEN_LEVELS = ['L1', 'L2'] as const;
/** Valeur de `M3ScreenLevel`. */
export type M3ScreenLevel = (typeof M3_SCREEN_LEVELS)[number];
/** Schéma de `M3ScreenLevel`. */
export const m3ScreenLevelSchema = z.enum(M3_SCREEN_LEVELS);

/** `M3L1Decision`. */
export const M3_L1_DECISIONS = [
  'not_relevant',
  'relevant_aggregate',
  'potential_icsr',
  'needs_full_text',
] as const;
/** Valeur de `M3L1Decision`. */
export type M3L1Decision = (typeof M3_L1_DECISIONS)[number];
/** Schéma de `M3L1Decision`. */
export const m3L1DecisionSchema = z.enum(M3_L1_DECISIONS);

/** `M3NotRelevantReason`. */
export const M3_NOT_RELEVANT_REASONS = [
  'no_drug_mention',
  'no_safety_content',
  'animal_or_in_vitro_only',
  'other_substance',
  'editorial_no_data',
  'duplicate_content',
  'other',
] as const;
/** Valeur de `M3NotRelevantReason`. */
export type M3NotRelevantReason = (typeof M3_NOT_RELEVANT_REASONS)[number];
/** Schéma de `M3NotRelevantReason`. */
export const m3NotRelevantReasonSchema = z.enum(M3_NOT_RELEVANT_REASONS);

/** `M3OutcomeType`. */
export const M3_OUTCOME_TYPES = [
  'valid_case',
  'invalid_case',
  'excluded_not_own_product',
  'other_mah_product_suspected',
  'secondary_data_study',
  'signal_candidate',
  'asr_relevant',
  'not_applicable',
] as const;
/** Valeur de `M3OutcomeType`. */
export type M3OutcomeType = (typeof M3_OUTCOME_TYPES)[number];
/** Schéma de `M3OutcomeType`. */
export const m3OutcomeTypeSchema = z.enum(M3_OUTCOME_TYPES);

/** `M3MissingCriterion`. */
export const M3_MISSING_CRITERIA = [
  'reporter',
  'patient',
  'suspect_product',
  'adverse_reaction',
] as const;
/** Valeur de `M3MissingCriterion`. */
export type M3MissingCriterion = (typeof M3_MISSING_CRITERIA)[number];
/** Schéma de `M3MissingCriterion`. */
export const m3MissingCriterionSchema = z.enum(M3_MISSING_CRITERIA);

/** `M3ExclusionCriterion`. */
export const M3_EXCLUSION_CRITERIA = [
  'country_of_marketing',
  'product_name',
  'active_ingredient',
  'pharmaceutical_form',
  'batch_number',
  'marketing_status',
  'other_characteristic',
] as const;
/** Valeur de `M3ExclusionCriterion`. */
export type M3ExclusionCriterion = (typeof M3_EXCLUSION_CRITERIA)[number];
/** Schéma de `M3ExclusionCriterion`. */
export const m3ExclusionCriterionSchema = z.enum(M3_EXCLUSION_CRITERIA);

/** `M3Day0Basis`. */
export const M3_DAY0_BASES = [
  'notice_retrieval',
  'full_text_receipt',
  'contractor_receipt',
  'author_followup',
  'conference_abstract',
  'followup_information',
] as const;
/** Valeur de `M3Day0Basis`. */
export type M3Day0Basis = (typeof M3_DAY0_BASES)[number];
/** Schéma de `M3Day0Basis`. */
export const m3Day0BasisSchema = z.enum(M3_DAY0_BASES);

/** `M3AcquisitionChannel`. */
export const M3_ACQUISITION_CHANNELS = [
  'open_access',
  'subscription',
  'pay_per_view',
  'document_delivery',
  'collective_licence',
  'author_copy',
] as const;
/** Valeur de `M3AcquisitionChannel`. */
export type M3AcquisitionChannel = (typeof M3_ACQUISITION_CHANNELS)[number];
/** Schéma de `M3AcquisitionChannel`. */
export const m3AcquisitionChannelSchema = z.enum(M3_ACQUISITION_CHANNELS);

/** `M3HandoffStatus`. */
export const M3_HANDOFF_STATUSES = ['pending', 'sent', 'failed', 'linked_existing'] as const;
/** Valeur de `M3HandoffStatus`. */
export type M3HandoffStatus = (typeof M3_HANDOFF_STATUSES)[number];
/** Schéma de `M3HandoffStatus`. */
export const m3HandoffStatusSchema = z.enum(M3_HANDOFF_STATUSES);
