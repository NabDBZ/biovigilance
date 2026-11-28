/**
 * Énumérations communes du modèle de données (M0 §5.2, `02_modele_donnees_commun.md`).
 *
 * Règle (`02` « Règles ») : une valeur nouvelle passe par une demande de contrat et une version
 * mineure de `@biovigil/contracts` ; une valeur retirée exige une version majeure.
 *
 * Les valeurs sont celles de l'API et du client Prisma (identifiants TypeScript). Quand la base
 * stocke une autre valeur (`@map`), elle est indiquée dans la documentation de l'énumération.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** Langue d'un document (`DocLanguage`). */
export const DOC_LANGUAGES = ['fr', 'en', 'bilingual', 'other'] as const;
/** Langue d'un document. */
export type DocLanguage = (typeof DOC_LANGUAGES)[number];
/** Schéma d'une {@link DocLanguage}. */
export const docLanguageSchema = z.enum(DOC_LANGUAGES);

/** Niveau de confidentialité d'un document (`Confidentiality`). */
export const CONFIDENTIALITIES = ['internal', 'confidential', 'restricted_pii'] as const;
/** Niveau de confidentialité. */
export type Confidentiality = (typeof CONFIDENTIALITIES)[number];
/** Schéma d'une {@link Confidentiality}. */
export const confidentialitySchema = z.enum(CONFIDENTIALITIES);

/** Rôle d'une organisation (`OrganizationRole`) ; `three_pl` est stocké `3pl` en base. */
export const ORGANIZATION_ROLES = [
  'biomed',
  'licensor',
  'cmo',
  'three_pl',
  'cro',
  'distributor',
  'pv_vendor',
  'hosting_provider',
  'authority',
  'other',
] as const;
/** Rôle d'une organisation. */
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];
/** Schéma d'un {@link OrganizationRole}. */
export const organizationRoleSchema = z.enum(ORGANIZATION_ROLES);

/** Nature d'une entente avec un partenaire (`AgreementKind`, A1). */
export const AGREEMENT_KINDS = [
  'quality_agreement',
  'sdea',
  'licence',
  'supply',
  'service',
  'data_processing',
  'hosting',
] as const;
/** Nature d'une entente. */
export type AgreementKind = (typeof AGREEMENT_KINDS)[number];
/** Schéma d'un {@link AgreementKind}. */
export const agreementKindSchema = z.enum(AGREEMENT_KINDS);

/** Classement RSD d'une substance (en vigueur depuis le 1er oct. 2026). */
export const RSD_SCHEDULES = [
  'annex1_narcotic',
  'annex2_part1_controlled',
  'annex2_part3_anabolic',
  'targeted',
  'restricted',
  'none',
] as const;
/** Classement RSD. */
export type RsdSchedule = (typeof RSD_SCHEDULES)[number];
/** Schéma d'un {@link RsdSchedule}. */
export const rsdScheduleSchema = z.enum(RSD_SCHEDULES);

/** Symbole RSD (`N`, `C`, `T`, aucun). */
export const RSD_SYMBOLS = ['N', 'C', 'T', 'none'] as const;
/** Symbole RSD. */
export type RsdSymbol = (typeof RSD_SYMBOLS)[number];
/** Schéma d'un {@link RsdSymbol}. */
export const rsdSymbolSchema = z.enum(RSD_SYMBOLS);

/** Statut d'un produit (`ProductStatus`). */
export const PRODUCT_STATUSES = [
  'development',
  'submitted',
  'authorized',
  'marketed',
  'dormant',
  'discontinued',
] as const;
/** Statut d'un produit. */
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
/** Schéma d'un {@link ProductStatus}. */
export const productStatusSchema = z.enum(PRODUCT_STATUSES);

/** Statut d'un DIN (`DinStatus`). */
export const DIN_STATUSES = ['pending', 'assigned', 'marketed', 'dormant', 'cancelled'] as const;
/** Statut d'un DIN. */
export type DinStatus = (typeof DIN_STATUSES)[number];
/** Schéma d'un {@link DinStatus}. */
export const dinStatusSchema = z.enum(DIN_STATUSES);

/** Format d'un DIN : 8 chiffres. */
export const dinSchema = z.string().regex(/^[0-9]{8}$/, 'DIN à 8 chiffres attendu');

/** Statut d'une autorisation réglementaire (`AuthorizationStatus`). */
export const AUTHORIZATION_STATUSES = [
  'draft',
  'pending',
  'active',
  'suspended',
  'expired',
  'cancelled',
] as const;
/** Statut d'une autorisation. */
export type AuthorizationStatus = (typeof AUTHORIZATION_STATUSES)[number];
/** Schéma d'un {@link AuthorizationStatus}. */
export const authorizationStatusSchema = z.enum(AUTHORIZATION_STATUSES);

/** Statut d'un compte utilisateur (`UserStatus`). */
export const USER_STATUSES = ['pending_activation', 'active', 'suspended', 'deactivated'] as const;
/** Statut d'un compte. */
export type UserStatus = (typeof USER_STATUSES)[number];
/** Schéma d'un {@link UserStatus}. */
export const userStatusSchema = z.enum(USER_STATUSES);

/** Type d'événement d'authentification (`AuthEventType`). */
export const AUTH_EVENT_TYPES = [
  'login_success',
  'login_failure',
  'logout',
  'session_timeout',
  'reauth_success',
  'reauth_failure',
  'mfa_missing',
  'token_refresh_failure',
] as const;
/** Type d'événement d'authentification. */
export type AuthEventType = (typeof AUTH_EVENT_TYPES)[number];
/** Schéma d'un {@link AuthEventType}. */
export const authEventTypeSchema = z.enum(AUTH_EVENT_TYPES);

/** Type de document (`DocumentType`). */
export const DOCUMENT_TYPES = [
  'template',
  'sop',
  'policy',
  'form',
  'report',
  'correspondence',
  'evidence',
  'publication',
  'agreement',
  'submission_package',
  'validation_record',
  'certificate',
  'legacy',
  'other',
] as const;
/** Type de document. */
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
/** Schéma d'un {@link DocumentType}. */
export const documentTypeSchema = z.enum(DOCUMENT_TYPES);

/** Origine d'un document (`DocumentOrigin`). */
export const DOCUMENT_ORIGINS = ['native', 'imported', 'generated'] as const;
/** Origine d'un document. */
export type DocumentOrigin = (typeof DOCUMENT_ORIGINS)[number];
/** Schéma d'un {@link DocumentOrigin}. */
export const documentOriginSchema = z.enum(DOCUMENT_ORIGINS);

/** Cycle de vie de conservation d'un document (`DocumentLifecycle`). */
export const DOCUMENT_LIFECYCLES = ['active', 'pending_disposal', 'disposed'] as const;
/** Cycle de vie de conservation. */
export type DocumentLifecycle = (typeof DOCUMENT_LIFECYCLES)[number];
/** Schéma d'un {@link DocumentLifecycle}. */
export const documentLifecycleSchema = z.enum(DOCUMENT_LIFECYCLES);

/** Statut d'une version de document (`DocumentVersionStatus`, machine à états M0 §3.2). */
export const DOCUMENT_VERSION_STATUSES = [
  'draft',
  'in_review',
  'approved',
  'signed',
  'submitted',
  'superseded',
  'obsolete',
] as const;
/** Statut d'une version de document. */
export type DocumentVersionStatus = (typeof DOCUMENT_VERSION_STATUSES)[number];
/** Schéma d'un {@link DocumentVersionStatus}. */
export const documentVersionStatusSchema = z.enum(DOCUMENT_VERSION_STATUSES);

/** Format du contenu d'une version (`ContentFormat`). */
export const CONTENT_FORMATS = ['tiptap_json', 'binary'] as const;
/** Format du contenu. */
export type ContentFormat = (typeof CONTENT_FORMATS)[number];
/** Schéma d'un {@link ContentFormat}. */
export const contentFormatSchema = z.enum(CONTENT_FORMATS);

/** Format d'un rendu (`RenditionFormat`). */
export const RENDITION_FORMATS = [
  'docx',
  'pdfa',
  'pdf',
  'xml',
  'zip',
  'text_extract',
  'ocr_pdf',
  'original',
] as const;
/** Format d'un rendu. */
export type RenditionFormat = (typeof RENDITION_FORMATS)[number];
/** Schéma d'un {@link RenditionFormat}. */
export const renditionFormatSchema = z.enum(RENDITION_FORMATS);

/** Nature de la cible d'une signature (`SignatureTargetKind`). */
export const SIGNATURE_TARGET_KINDS = ['document_version', 'entity_snapshot'] as const;
/** Nature de la cible d'une signature. */
export type SignatureTargetKind = (typeof SIGNATURE_TARGET_KINDS)[number];
/** Schéma d'un {@link SignatureTargetKind}. */
export const signatureTargetKindSchema = z.enum(SIGNATURE_TARGET_KINDS);

/** Statut d'une étape de signature (`SignatureStepStatus`). */
export const SIGNATURE_STEP_STATUSES = ['pending', 'signed', 'declined', 'cancelled'] as const;
/** Statut d'une étape de signature. */
export type SignatureStepStatus = (typeof SIGNATURE_STEP_STATUSES)[number];
/** Schéma d'un {@link SignatureStepStatus}. */
export const signatureStepStatusSchema = z.enum(SIGNATURE_STEP_STATUSES);

/** Statut d'une demande de destruction (`DisposalStatus`). */
export const DISPOSAL_STATUSES = [
  'proposed',
  'under_review',
  'approved',
  'executed',
  'rejected',
] as const;
/** Statut d'une demande de destruction. */
export type DisposalStatus = (typeof DISPOSAL_STATUSES)[number];
/** Schéma d'un {@link DisposalStatus}. */
export const disposalStatusSchema = z.enum(DISPOSAL_STATUSES);

/** Statut d'une échéance (`DeadlineStatus`). */
export const DEADLINE_STATUSES = ['open', 'met', 'missed', 'waived', 'superseded'] as const;
/** Statut d'une échéance. */
export type DeadlineStatus = (typeof DEADLINE_STATUSES)[number];
/** Schéma d'un {@link DeadlineStatus}. */
export const deadlineStatusSchema = z.enum(DEADLINE_STATUSES);

/** Statut d'une tâche (`TaskStatus`). */
export const TASK_STATUSES = ['open', 'in_progress', 'blocked', 'done', 'cancelled'] as const;
/** Statut d'une tâche. */
export type TaskStatus = (typeof TASK_STATUSES)[number];
/** Schéma d'un {@link TaskStatus}. */
export const taskStatusSchema = z.enum(TASK_STATUSES);

/** Priorité d'une tâche (`TaskPriority`). */
export const TASK_PRIORITIES = ['low', 'normal', 'high', 'critical'] as const;
/** Priorité d'une tâche. */
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
/** Schéma d'une {@link TaskPriority}. */
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);

/** Canal de notification (`NotificationChannel`). */
export const NOTIFICATION_CHANNELS = ['in_app', 'email'] as const;
/** Canal de notification. */
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
/** Schéma d'un {@link NotificationChannel}. */
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);

/** Statut d'une notification (`NotificationStatus`). */
export const NOTIFICATION_STATUSES = ['queued', 'sent', 'failed', 'read'] as const;
/** Statut d'une notification. */
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
/** Schéma d'un {@link NotificationStatus}. */
export const notificationStatusSchema = z.enum(NOTIFICATION_STATUSES);

/** Statut d'un lot d'import (`ImportBatchStatus`). */
export const IMPORT_BATCH_STATUSES = [
  'draft',
  'ingesting',
  'review',
  'completed',
  'cancelled',
] as const;
/** Statut d'un lot d'import. */
export type ImportBatchStatus = (typeof IMPORT_BATCH_STATUSES)[number];
/** Schéma d'un {@link ImportBatchStatus}. */
export const importBatchStatusSchema = z.enum(IMPORT_BATCH_STATUSES);

/** Statut d'un item d'import (`ImportItemStatus`). */
export const IMPORT_ITEM_STATUSES = [
  'received',
  'extracted',
  'needs_review',
  'confirmed',
  'excluded',
  'failed',
  'duplicate',
] as const;
/** Statut d'un item d'import. */
export type ImportItemStatus = (typeof IMPORT_ITEM_STATUSES)[number];
/** Schéma d'un {@link ImportItemStatus}. */
export const importItemStatusSchema = z.enum(IMPORT_ITEM_STATUSES);

/** Statut d'une demande de changement de configuration (`ConfigChangeStatus`). */
export const CONFIG_CHANGE_STATUSES = ['proposed', 'approved', 'applied', 'rejected'] as const;
/** Statut d'une demande de changement de configuration. */
export type ConfigChangeStatus = (typeof CONFIG_CHANGE_STATUSES)[number];
/** Schéma d'un {@link ConfigChangeStatus}. */
export const configChangeStatusSchema = z.enum(CONFIG_CHANGE_STATUSES);

/** Statut d'une demande de contrat (`ContractRequestStatus`). */
export const CONTRACT_REQUEST_STATUSES = ['proposed', 'accepted', 'rejected', 'released'] as const;
/** Statut d'une demande de contrat. */
export type ContractRequestStatus = (typeof CONTRACT_REQUEST_STATUSES)[number];
/** Schéma d'un {@link ContractRequestStatus}. */
export const contractRequestStatusSchema = z.enum(CONTRACT_REQUEST_STATUSES);

/**
 * Calendriers de jours fériés (`HolidayCalendarDay.calendar`) : fédéral, Québec, et `ON`
 * (jours ouvrables de Santé Canada à Ottawa, jour réputé de réception ; INT-09).
 */
export const HOLIDAY_CALENDARS = ['CA_FED', 'QC', 'ON'] as const;
/** Calendrier de jours fériés. */
export type HolidayCalendar = (typeof HOLIDAY_CALENDARS)[number];
/** Schéma d'un {@link HolidayCalendar}. */
export const holidayCalendarSchema = z.enum(HOLIDAY_CALENDARS);

// ───── Énumérations issues des décisions d'intégration (A19, `04_registres_transverses.md` §1) ─────

/**
 * Type de partenaire (`PartnerType`) ; `three_pl` est stocké `3pl` en base ; `it_vendor` :
 * fournisseurs TI (DC-M7-04).
 */
export const PARTNER_TYPES = [
  'licensor',
  'cmo',
  'three_pl',
  'cro',
  'distributor',
  'pv_vendor',
  'hosting_provider',
  'it_vendor',
] as const;
/** Type de partenaire. */
export type PartnerType = (typeof PARTNER_TYPES)[number];
/** Schéma d'un {@link PartnerType}. */
export const partnerTypeSchema = z.enum(PARTNER_TYPES);

/**
 * Type d'autorisation réglementaire (`AuthorizationType`) ; CR-M5-01 ajoute `del_amendment`,
 * `pcpa_tpf`, `inesss_evaluation`, `market_notification`, `right_to_sell`,
 * `small_business_status` (le détail reste dans `M5AuthorizationDetail.subtype`).
 */
export const AUTHORIZATION_TYPES = [
  'din',
  'noc',
  'admin_submission',
  'rsd_dealer_licence',
  'del',
  'import_permit',
  'export_permit',
  'ramq_listing',
  'ramq_manufacturer_recognition',
  'del_amendment',
  'pcpa_tpf',
  'inesss_evaluation',
  'market_notification',
  'right_to_sell',
  'small_business_status',
] as const;
/** Type d'autorisation réglementaire. */
export type AuthorizationType = (typeof AUTHORIZATION_TYPES)[number];
/** Schéma d'un {@link AuthorizationType}. */
export const authorizationTypeSchema = z.enum(AUTHORIZATION_TYPES);

/**
 * Désignation réglementaire (`RegulatoryRole`, portée par `PersonRegulatoryRole`, pas par le
 * RBAC) ; `qhp` = PSQ, professionnel de la santé qualifié (DC-M2-04).
 */
export const REGULATORY_ROLES = [
  'rp',
  'qp',
  'aqp',
  'pv_head',
  'pv_head_alternate',
  'qa_head',
  'privacy_officer',
  'qhp',
] as const;
/** Désignation réglementaire. */
export type RegulatoryRole = (typeof REGULATORY_ROLES)[number];
/** Schéma d'un {@link RegulatoryRole}. */
export const regulatoryRoleSchema = z.enum(REGULATORY_ROLES);

/**
 * Autorité destinataire d'une `Submission` (DC-M2-01, DC-M6-01, M4-00, DC-M7-05) ; `HC_OSIP`
 * refusée (DC-M2-01).
 */
export const SUBMISSION_AUTHORITIES = [
  'HC_CV',
  'HC_MHPD',
  'HC_PDD',
  'HC_OCS',
  'HC_ROEB',
  'HC_SHORTAGES',
  'RAMQ',
  'INESSS',
  'pCPA',
  'CAI',
] as const;
/** Autorité destinataire d'une soumission. */
export type SubmissionAuthority = (typeof SUBMISSION_AUTHORITIES)[number];
/** Schéma d'une {@link SubmissionAuthority}. */
export const submissionAuthoritySchema = z.enum(SUBMISSION_AUTHORITIES);

/** Canal de transmission d'une `Submission` (DC-M6-01 : `CESG_WEBTRADER` remplacé par `CESG_USP`). */
export const SUBMISSION_CHANNELS = [
  'CESG_AS2',
  'CESG_USP',
  'CESG_API',
  'CVP_AS2',
  'email',
  'portal',
  'fax',
  'mail',
  'physical_media',
] as const;
/** Canal de transmission. */
export type SubmissionChannel = (typeof SUBMISSION_CHANNELS)[number];
/** Schéma d'un {@link SubmissionChannel}. */
export const submissionChannelSchema = z.enum(SUBMISSION_CHANNELS);

/** Statut d'une `Submission` (DC-M6-01, C-16 : énumération au lieu d'une chaîne libre). */
export const SUBMISSION_STATUSES = [
  'draft',
  'packaging',
  'ready',
  'queued',
  'sent',
  'acknowledged',
  'rejected',
  'cancelled',
] as const;
/** Statut d'une soumission. */
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
/** Schéma d'un {@link SubmissionStatus}. */
export const submissionStatusSchema = z.enum(SUBMISSION_STATUSES);

/** Source d'une recherche réglementaire tracée (`SearchRecordSource`, 17 valeurs ; CR-M5-02, DC-M3-03). */
export const SEARCH_RECORD_SOURCES = [
  'literature',
  'bdpp',
  'recalls',
  'cv_database',
  'web',
  'foreign_authority',
  'noc',
  'gsur',
  'patent_register',
  'data_protection',
  'shortages',
  'gazette',
  'regulatory_web',
  'ramq',
  'inesss',
  'pcpa',
  'internal_document',
] as const;
/** Source d'une recherche réglementaire. */
export type SearchRecordSource = (typeof SEARCH_RECORD_SOURCES)[number];
/** Schéma d'une {@link SearchRecordSource}. */
export const searchRecordSourceSchema = z.enum(SEARCH_RECORD_SOURCES);
