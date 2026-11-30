/**
 * Énumérations de M1 — cas individuels (ICSR) et E2B(R3) (`M1_cas_individuels.md` §3 et §5).
 *
 * Les valeurs reprennent les énumérations Prisma de `packages/db/schema/m1-icsr.prisma` (lot
 * M1-02) ; chaque liste est accompagnée de son schéma Zod.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Canal de réception d'un signalement (`IcsrIntake.channel`). */
export const INTAKE_CHANNELS = [
  'web_form',
  'email',
  'phone',
  'partner',
  'literature',
  'quality_complaint',
  'canada_vigilance',
  'hospital',
  'social_media',
  'patient_support_program',
  'market_research',
  'regulatory_foreign',
  'other',
] as const;
/** Canal de réception. */
export type IntakeChannel = (typeof INTAKE_CHANNELS)[number];
/** Schéma d'un {@link IntakeChannel}. */
export const intakeChannelSchema = z.enum(INTAKE_CHANNELS);

/** États d'une réception (`IcsrIntake.status`, §3.2). */
export const INTAKE_STATUSES = [
  'received',
  'incomplete',
  'valid',
  'non_case_information',
  'linked_new_case',
  'linked_followup',
  'duplicate',
  'out_of_scope',
] as const;
/** État d'une réception. */
export type IntakeStatus = (typeof INTAKE_STATUSES)[number];
/** Schéma d'un {@link IntakeStatus}. */
export const intakeStatusSchema = z.enum(INTAKE_STATUSES);

/** États d'un cas (`IcsrCase.status`, §3.3). */
export const CASE_STATUSES = [
  'data_entry',
  'coding',
  'triage',
  'medical_review',
  'approval',
  'submission_pending',
  'submitted',
  'submission_rejected',
  'acknowledged',
  'closed_pending_followup',
  'nullification_pending',
  'nullified',
  'closed',
] as const;
/** État d'un cas. */
export type CaseStatus = (typeof CASE_STATUSES)[number];
/** Schéma d'un {@link CaseStatus}. */
export const caseStatusSchema = z.enum(CASE_STATUSES);

/** Nature d'une version de cas (C.1.11.1 pour `nullification` et `amendment`). */
export const VERSION_KINDS = ['initial', 'followup', 'amendment', 'nullification'] as const;
/** Nature d'une version. */
export type VersionKind = (typeof VERSION_KINDS)[number];
/** Schéma d'un {@link VersionKind}. */
export const versionKindSchema = z.enum(VERSION_KINDS);

/** État d'une version de cas. */
export const VERSION_STATUSES = ['draft', 'in_review', 'approved', 'locked'] as const;
/** État d'une version. */
export type VersionStatus = (typeof VERSION_STATUSES)[number];
/** Schéma d'un {@link VersionStatus}. */
export const versionStatusSchema = z.enum(VERSION_STATUSES);

/** Type de rapport (C.1.3 = 1..4). */
export const REPORT_TYPES = ['spontaneous', 'study', 'other', 'not_available'] as const;
/** Type de rapport. */
export type ReportType = (typeof REPORT_TYPES)[number];
/** Schéma d'un {@link ReportType}. */
export const reportTypeSchema = z.enum(REPORT_TYPES);

/** Nature de la source : spontanée ou sollicitée (REQ-M1-008). */
export const SOURCE_NATURES = ['unsolicited', 'solicited'] as const;
/** Nature de la source. */
export type SourceNature = (typeof SOURCE_NATURES)[number];
/** Schéma d'un {@link SourceNature}. */
export const sourceNatureSchema = z.enum(SOURCE_NATURES);

/** Qualification du déclarant (C.2.r.4). */
export const REPORTER_QUALIFICATIONS = [
  'physician',
  'pharmacist',
  'other_hcp',
  'lawyer',
  'consumer',
  'unknown',
] as const;
/** Qualification du déclarant. */
export type ReporterQualification = (typeof REPORTER_QUALIFICATIONS)[number];
/** Schéma d'une {@link ReporterQualification}. */
export const reporterQualificationSchema = z.enum(REPORTER_QUALIFICATIONS);

/** Sexe (D.5) ; `masked` = non transmis (minimisation). */
export const SEXES = ['male', 'female', 'unknown', 'masked'] as const;
/** Sexe. */
export type Sex = (typeof SEXES)[number];
/** Schéma d'un {@link Sex}. */
export const sexSchema = z.enum(SEXES);

/** Unité d'âge (D.2.2b, UCUM). */
export const AGE_UNITS = ['year', 'month', 'week', 'day', 'hour', 'decade'] as const;
/** Unité d'âge. */
export type AgeUnit = (typeof AGE_UNITS)[number];
/** Schéma d'une {@link AgeUnit}. */
export const ageUnitSchema = z.enum(AGE_UNITS);

/** Groupe d'âge (D.2.3). */
export const AGE_GROUPS = ['neonate', 'infant', 'child', 'adolescent', 'adult', 'elderly'] as const;
/** Groupe d'âge. */
export type AgeGroup = (typeof AGE_GROUPS)[number];
/** Schéma d'un {@link AgeGroup}. */
export const ageGroupSchema = z.enum(AGE_GROUPS);

/** Rôle d'un produit dans le cas (G.k.1). */
export const DRUG_ROLES = ['suspect', 'concomitant', 'interacting', 'not_administered'] as const;
/** Rôle d'un produit. */
export type DrugRole = (typeof DRUG_ROLES)[number];
/** Schéma d'un {@link DrugRole}. */
export const drugRoleSchema = z.enum(DRUG_ROLES);

/** Mesure prise avec le produit (G.k.8). */
export const ACTIONS_TAKEN = [
  'withdrawn',
  'dose_reduced',
  'dose_increased',
  'dose_not_changed',
  'unknown',
  'not_applicable',
] as const;
/** Mesure prise. */
export type ActionTaken = (typeof ACTIONS_TAKEN)[number];
/** Schéma d'une {@link ActionTaken}. */
export const actionTakenSchema = z.enum(ACTIONS_TAKEN);

/** Évolution d'une réaction (E.i.7). */
export const OUTCOMES = [
  'recovered',
  'recovering',
  'not_recovered',
  'recovered_with_sequelae',
  'fatal',
  'unknown',
] as const;
/** Évolution. */
export type Outcome = (typeof OUTCOMES)[number];
/** Schéma d'un {@link Outcome}. */
export const outcomeSchema = z.enum(OUTCOMES);

/** Réintroduction (G.k.9.i.4). */
export const RECHALLENGES = [
  'yes_recurred',
  'yes_not_recurred',
  'yes_unknown',
  'not_done',
] as const;
/** Réintroduction. */
export type Rechallenge = (typeof RECHALLENGES)[number];
/** Schéma d'un {@link Rechallenge}. */
export const rechallengeSchema = z.enum(RECHALLENGES);

/** Situations spéciales (G.k.10.r, grossesse, manque d'efficacité, substance désignée…). */
export const SPECIAL_SITUATIONS = [
  'overdose',
  'medication_error',
  'misuse',
  'abuse',
  'dependence',
  'withdrawal',
  'diversion',
  'off_label',
  'occupational_exposure',
  'counterfeit',
  'lack_of_efficacy',
  'pregnancy_exposure',
  'breastfeeding_exposure',
  'paternal_exposure',
  'expired_product',
  'quality_defect',
  'accidental_exposure',
] as const;
/** Situation spéciale. */
export type SpecialSituation = (typeof SPECIAL_SITUATIONS)[number];
/** Schéma d'une {@link SpecialSituation}. */
export const specialSituationSchema = z.enum(SPECIAL_SITUATIONS);

/**
 * Situations relevant d'un problème de qualité transmis à M4 (`icsr.case.quality_issue_flagged`).
 */
export const QUALITY_ISSUE_SITUATIONS = [
  'counterfeit',
  'quality_defect',
  'expired_product',
] as const;
/** Situation de qualité. */
export type QualityIssueSituation = (typeof QUALITY_ISSUE_SITUATIONS)[number];
/** Schéma d'une {@link QualityIssueSituation}. */
export const qualityIssueSituationSchema = z.enum(QUALITY_ISSUE_SITUATIONS);

/** Destinataire d'une déclaration. */
export const DESTINATIONS = ['HC_CV', 'LICENSOR'] as const;
/** Destinataire. */
export type Destination = (typeof DESTINATIONS)[number];
/** Schéma d'une {@link Destination}. */
export const destinationSchema = z.enum(DESTINATIONS);

/** Format d'un message. */
export const E2B_FORMATS = ['R3', 'R2', 'CIOMS_PDF'] as const;
/** Format d'un message. */
export type E2bFormat = (typeof E2B_FORMATS)[number];
/** Schéma d'un {@link E2bFormat}. */
export const e2bFormatSchema = z.enum(E2B_FORMATS);

/** États d'un message E2B (§3.4). */
export const MESSAGE_STATUSES = [
  'generated',
  'validation_failed',
  'valid',
  'approved_for_submission',
  'queued',
  'sent',
  'ack_accepted',
  'ack_error',
  'ack_rejected',
  'superseded',
] as const;
/** État d'un message. */
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/** Schéma d'un {@link MessageStatus}. */
export const messageStatusSchema = z.enum(MESSAGE_STATUSES);

/** Code d'acquittement du lot (ACK.A.4). */
export const ACK_BATCH_CODES = ['AA', 'AE', 'AR'] as const;
/** Code d'acquittement du lot. */
export type AckBatchCode = (typeof ACK_BATCH_CODES)[number];
/** Schéma d'un {@link AckBatchCode}. */
export const ackBatchCodeSchema = z.enum(ACK_BATCH_CODES);

/** Code d'acquittement du message (ACK.B.r.6). */
export const ACK_MESSAGE_CODES = ['CA', 'CR'] as const;
/** Code d'acquittement du message. */
export type AckMessageCode = (typeof ACK_MESSAGE_CODES)[number];
/** Schéma d'un {@link AckMessageCode}. */
export const ackMessageCodeSchema = z.enum(ACK_MESSAGE_CODES);

/** Décision sur un candidat doublon. */
export const DUPLICATE_DECISIONS = [
  'pending',
  'duplicate',
  'not_duplicate',
  'followup_of',
] as const;
/** Décision sur un candidat doublon. */
export type DuplicateDecision = (typeof DUPLICATE_DECISIONS)[number];
/** Schéma d'une {@link DuplicateDecision}. */
export const duplicateDecisionSchema = z.enum(DUPLICATE_DECISIONS);

/** État d'une demande de suivi. */
export const FOLLOW_UP_STATUSES = ['planned', 'sent', 'answered', 'no_answer', 'closed'] as const;
/** État d'une demande de suivi. */
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];
/** Schéma d'un {@link FollowUpStatus}. */
export const followUpStatusSchema = z.enum(FOLLOW_UP_STATUSES);

/** Sens d'un échange avec un partenaire. */
export const EXCHANGE_DIRECTIONS = ['inbound', 'outbound'] as const;
/** Sens d'un échange. */
export type ExchangeDirection = (typeof EXCHANGE_DIRECTIONS)[number];
/** Schéma d'une {@link ExchangeDirection}. */
export const exchangeDirectionSchema = z.enum(EXCHANGE_DIRECTIONS);

/** Méthode d'évaluation de la causalité (G.k.9.i.2.r.2). */
export const CAUSALITY_METHODS = [
  'who_umc',
  'naranjo',
  'global_introspection',
  'reporter_opinion',
  'other',
] as const;
/** Méthode de causalité. */
export type CausalityMethod = (typeof CAUSALITY_METHODS)[number];
/** Schéma d'une {@link CausalityMethod}. */
export const causalityMethodSchema = z.enum(CAUSALITY_METHODS);

/** Source d'une évaluation de causalité (G.k.9.i.2.r.1). */
export const CAUSALITY_SOURCES = ['reporter', 'company', 'regulator'] as const;
/** Source d'une évaluation de causalité. */
export const causalitySourceSchema = z.enum(CAUSALITY_SOURCES);

/** Origine de la gravité (le déclarant prévaut, REQ-M1-007). */
export const SERIOUSNESS_SOURCES = ['reporter', 'company', 'both'] as const;
/** Schéma de l'origine de la gravité. */
export const seriousnessSourceSchema = z.enum(SERIOUSNESS_SOURCES);

/** Critères de gravité E.i.3.2 (a à f). */
export const SERIOUSNESS_CRITERIA = [
  'death',
  'life_threatening',
  'hospitalization',
  'disability',
  'congenital_anomaly',
  'other_medically_important',
] as const;
/** Critère de gravité. */
export type SeriousnessCriterion = (typeof SERIOUSNESS_CRITERIA)[number];
/** Schéma d'un {@link SeriousnessCriterion}. */
export const seriousnessCriterionSchema = z.enum(SERIOUSNESS_CRITERIA);

/** Sections E2B d'une version de cas (correctif partiel, `changedSections`). */
export const CASE_SECTIONS = ['C', 'D', 'E', 'F', 'G', 'H'] as const;
/** Section E2B. */
export type CaseSection = (typeof CASE_SECTIONS)[number];
/** Schéma d'une {@link CaseSection}. */
export const caseSectionSchema = z.enum(CASE_SECTIONS);

/** Mode de rattachement d'une réception valide (`POST /intakes/{id}/link`). */
export const INTAKE_LINK_MODES = ['new_case', 'followup', 'duplicate'] as const;
/** Schéma du mode de rattachement. */
export const intakeLinkModeSchema = z.enum(INTAKE_LINK_MODES);

/**
 * Résultat de `POST /cases/from-literature` (DC-M3-01). `validity_pending` : descripteurs
 * structurés absents, intake en revue de validité (décision 2026-11-29b « AM »).
 */
export const LITERATURE_CASE_STATUSES = [
  'created',
  'followup_linked',
  'duplicate_review',
  'validity_pending',
] as const;
/** Résultat d'une création depuis la littérature. */
export type LiteratureCaseStatus = (typeof LITERATURE_CASE_STATUSES)[number];
/** Schéma d'un {@link LiteratureCaseStatus}. */
export const literatureCaseStatusSchema = z.enum(LITERATURE_CASE_STATUSES);

/** Base du jour 0 imposé par M3 pour un cas de littérature. */
export const LITERATURE_DAY0_BASES = [
  'search_run_date',
  'article_receipt',
  'full_text_obtained',
  'translation_received',
  'other',
] as const;
/** Schéma de la base du jour 0 de littérature. */
export const literatureDay0BasisSchema = z.enum(LITERATURE_DAY0_BASES);

/** Caractère prévu agrégé d'un cas (API agrégée, DC-M2-03). */
export const EXPECTEDNESS_VALUES = ['expected', 'unexpected', 'not_assessed'] as const;
/** Caractère prévu agrégé. */
export const expectednessSchema = z.enum(EXPECTEDNESS_VALUES);

/** Format d'échange convenu dans une entente de PV. */
export const EXCHANGE_FORMATS = ['e2b_r3', 'e2b_r2', 'cioms', 'line_listing'] as const;
/** Méthode d'un échange avec un partenaire. */
export const EXCHANGE_METHODS = ['e2b', 'cioms', 'secure_email', 'portal', 'sftp'] as const;
/** Canal d'une demande de suivi. */
export const FOLLOW_UP_CHANNELS = ['email', 'phone', 'mail', 'partner'] as const;
/** Fréquence de réconciliation avec un partenaire. */
export const RECONCILIATION_FREQUENCIES = ['monthly', 'quarterly'] as const;
/** Type de jours d'une entente de PV. */
export const SDEA_DAY_TYPES = ['calendar', 'business'] as const;
