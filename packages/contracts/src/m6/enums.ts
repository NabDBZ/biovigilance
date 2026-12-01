/**
 * Énumérations de M6 (Soumissions, `M6_soumissions.md` §3 et §5) et barrière du mode direct
 * (§11.1).
 *
 * Les canaux et les autorités de l'API sont ceux du socle (`SUBMISSION_CHANNELS`,
 * `SUBMISSION_AUTHORITIES`, DC-M6-01) : l'énumération Prisma `M6Channel` (minuscules) n'en est
 * que la projection en base (lot M6-01).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import type { ModuleCode } from '../common.js';
import type { SubmissionAuthority, SubmissionChannel } from '../enums.js';

/** Format d'un dossier (`M6DossierFormat`). */
export const M6_DOSSIER_FORMATS = ['ectd', 'non_ectd'] as const;
/** Format d'un dossier. */
export type M6DossierFormat = (typeof M6_DOSSIER_FORMATS)[number];
/** Schéma d'un {@link M6DossierFormat}. */
export const m6DossierFormatSchema = z.enum(M6_DOSSIER_FORMATS);

/** Nature d'un dossier (`M6DossierKind`). */
export const M6_DOSSIER_KINDS = ['human_drug', 'master_file', 'clinical_trial', 'other'] as const;
/** Nature d'un dossier. */
export type M6DossierKind = (typeof M6_DOSSIER_KINDS)[number];
/** Schéma d'un {@link M6DossierKind}. */
export const m6DossierKindSchema = z.enum(M6_DOSSIER_KINDS);

/** État d'un dossier. */
export const M6_DOSSIER_STATUSES = ['active', 'requested', 'closed'] as const;
/** État d'un dossier. */
export type M6DossierStatus = (typeof M6_DOSSIER_STATUSES)[number];
/** Schéma d'un {@link M6DossierStatus}. */
export const m6DossierStatusSchema = z.enum(M6_DOSSIER_STATUSES);

/** État d'une demande de numéro de dossier (`M6DossierIdRequest.status`). */
export const M6_DOSSIER_ID_REQUEST_STATUSES = ['draft', 'sent', 'assigned', 'cancelled'] as const;
/** État d'une demande de numéro de dossier. */
export type M6DossierIdRequestStatus = (typeof M6_DOSSIER_ID_REQUEST_STATUSES)[number];
/** Schéma d'un {@link M6DossierIdRequestStatus}. */
export const m6DossierIdRequestStatusSchema = z.enum(M6_DOSSIER_ID_REQUEST_STATUSES);

/**
 * Mode de remise (`M6Mode`) : `package` = paquet à télécharger puis téléversé par l'utilisateur
 * (USP, portail) avec preuve consignée ; `direct` = transmission par connecteur (AS2, API).
 */
export const M6_DELIVERY_MODES = ['package', 'direct'] as const;
/** Mode de remise. */
export type M6DeliveryMode = (typeof M6_DELIVERY_MODES)[number];
/** Schéma d'un {@link M6DeliveryMode}. */
export const m6DeliveryModeSchema = z.enum(M6_DELIVERY_MODES);

/**
 * Mode de remise par défaut, et **seul mode actif** tant que la barrière du §11.1 n'est pas
 * levée pour le canal (aucune transmission réelle).
 */
export const M6_DEFAULT_DELIVERY_MODE: M6DeliveryMode = 'package';

/** Environnement d'un canal (`M6Environment`). */
export const M6_ENVIRONMENTS = ['test', 'production'] as const;
/** Environnement d'un canal. */
export type M6Environment = (typeof M6_ENVIRONMENTS)[number];
/** Schéma d'un {@link M6Environment}. */
export const m6EnvironmentSchema = z.enum(M6_ENVIRONMENTS);

/** État d'un paquet (`M6PackageStatus`, §3.4). */
export const M6_PACKAGE_STATUSES = [
  'draft',
  'assembling',
  'assembled',
  'validating',
  'validation_failed',
  'validated',
  'signed',
  'superseded',
] as const;
/** État d'un paquet. */
export type M6PackageStatus = (typeof M6_PACKAGE_STATUSES)[number];
/** Schéma d'un {@link M6PackageStatus}. */
export const m6PackageStatusSchema = z.enum(M6_PACKAGE_STATUSES);

/** État d'une transmission (`M6TransmissionStatus`, §3.3). */
export const M6_TRANSMISSION_STATUSES = [
  'queued',
  'sending',
  'failed_transport',
  'sent_awaiting_mdn',
  'mdn_received',
  'gateway_ack',
  'hc_receipt_received',
  'hc_validation_failed',
  'accepted',
  'rejected',
  'manual_pending',
  'manual_recorded',
  'cancelled',
] as const;
/** État d'une transmission. */
export type M6TransmissionStatus = (typeof M6_TRANSMISSION_STATUSES)[number];
/** Schéma d'un {@link M6TransmissionStatus}. */
export const m6TransmissionStatusSchema = z.enum(M6_TRANSMISSION_STATUSES);

/** États terminaux d'une transmission (aucune transition sortante, §3.3). */
export const M6_TERMINAL_TRANSMISSION_STATUSES: readonly M6TransmissionStatus[] = [
  'hc_validation_failed',
  'accepted',
  'rejected',
  'cancelled',
];

/** Type d'accusé (`M6AckType`). */
export const M6_ACK_TYPES = [
  'as2_mdn',
  'fda_ack',
  'hc_ack_receipt',
  'hc_validation_report',
  'e2b_ack',
  'email_auto_reply',
  'portal_confirmation',
  'fax_report',
  'courier_receipt',
  'other',
] as const;
/** Type d'accusé. */
export type M6AckType = (typeof M6_ACK_TYPES)[number];
/** Schéma d'un {@link M6AckType}. */
export const m6AckTypeSchema = z.enum(M6_ACK_TYPES);

/** Méthode de rapprochement d'un accusé. */
export const M6_ACK_MATCH_METHODS = ['message_id', 'core_id', 'subject', 'manual'] as const;
/** Méthode de rapprochement. */
export type M6AckMatchMethod = (typeof M6_ACK_MATCH_METHODS)[number];
/** Schéma d'un {@link M6AckMatchMethod}. */
export const m6AckMatchMethodSchema = z.enum(M6_ACK_MATCH_METHODS);

/** Code d'un accusé E2B (valeurs ICH ; liste du TPMO à confirmer, QO M6 §15-5). */
export const M6_E2B_ACK_CODES = ['AA', 'AE', 'AR'] as const;
/** Code d'un accusé E2B. */
export type M6E2bAckCode = (typeof M6_E2B_ACK_CODES)[number];
/** Schéma d'un {@link M6E2bAckCode}. */
export const m6E2bAckCodeSchema = z.enum(M6_E2B_ACK_CODES);

/** Gravité d'un constat de validation (`M6Severity`). */
export const M6_SEVERITIES = ['error', 'warning', 'info'] as const;
/** Gravité d'un constat. */
export type M6Severity = (typeof M6_SEVERITIES)[number];
/** Schéma d'un {@link M6Severity}. */
export const m6SeveritySchema = z.enum(M6_SEVERITIES);

/** Jeu de règles de validation (`M6ValidationRun.rulesetCode`). */
export const M6_RULESET_CODES = ['HC_NONECTD', 'HC_ECTD', 'BIOVIGIL_PRE', 'PDF'] as const;
/** Jeu de règles de validation. */
export type M6RulesetCode = (typeof M6_RULESET_CODES)[number];
/** Schéma d'un {@link M6RulesetCode}. */
export const m6RulesetCodeSchema = z.enum(M6_RULESET_CODES);

/** Type de démarche externe (`M6EnrollmentKind`, §11.1). */
export const M6_ENROLLMENT_KINDS = [
  'fda_esg_account_test',
  'fda_esg_account_prod',
  'fda_lnr',
  'hc_rep_company_id',
  'tpmo_e2b_test',
  'tpmo_e2b_prod',
  'ocs_csps_portal',
  'ocs_email_confirmed',
  'shortages_site',
  'inesss_portal',
  'ramq_contacts',
  'pcpa_contacts',
  'fax_provider',
  'shared_mailbox',
  'hpfb_esign_policy',
  'guidance_documents_received',
] as const;
/** Type de démarche externe. */
export type M6EnrollmentKind = (typeof M6_ENROLLMENT_KINDS)[number];
/** Schéma d'un {@link M6EnrollmentKind}. */
export const m6EnrollmentKindSchema = z.enum(M6_ENROLLMENT_KINDS);

/** État d'une démarche externe (`M6EnrollmentStatus`). */
export const M6_ENROLLMENT_STATUSES = [
  'not_started',
  'in_progress',
  'test_passed',
  'production',
  'suspended',
  'expired',
] as const;
/** État d'une démarche externe. */
export type M6EnrollmentStatus = (typeof M6_ENROLLMENT_STATUSES)[number];
/** Schéma d'un {@link M6EnrollmentStatus}. */
export const m6EnrollmentStatusSchema = z.enum(M6_ENROLLMENT_STATUSES);

/** Rôle d'un contact réglementaire (`M6ContactRole`). */
export const M6_CONTACT_ROLES = [
  'regulatory_primary',
  'regulatory_alternate',
  'pv_primary',
  'pv_alternate',
  'billing',
  'ocs_official_individual',
  'qp_rsd',
  'esg_administrator',
  'inesss_access_manager',
  'shortages_poster',
  'other',
] as const;
/** Rôle d'un contact réglementaire. */
export type M6ContactRole = (typeof M6_CONTACT_ROLES)[number];
/** Schéma d'un {@link M6ContactRole}. */
export const m6ContactRoleSchema = z.enum(M6_CONTACT_ROLES);

/** Nature d'une preuve d'envoi (`M6ProofKind`). */
export const M6_PROOF_KINDS = [
  'eml',
  'email_headers',
  'auto_reply',
  'portal_confirmation_pdf',
  'portal_screenshot',
  'fax_report',
  'courier_tracking',
  'manual_note',
] as const;
/** Nature d'une preuve d'envoi. */
export type M6ProofKind = (typeof M6_PROOF_KINDS)[number];
/** Schéma d'un {@link M6ProofKind}. */
export const m6ProofKindSchema = z.enum(M6_PROOF_KINDS);

/** Usage d'un certificat (`M6Certificate.purpose`). */
export const M6_CERTIFICATE_PURPOSES = [
  'as2_own',
  'as2_partner_fda',
  'as2_partner_cvp',
  'tls',
] as const;
/** Usage d'un certificat. */
export type M6CertificatePurpose = (typeof M6_CERTIFICATE_PURPOSES)[number];
/** Schéma d'un {@link M6CertificatePurpose}. */
export const m6CertificatePurposeSchema = z.enum(M6_CERTIFICATE_PURPOSES);

/** État d'un certificat. */
export const M6_CERTIFICATE_STATUSES = ['active', 'pending', 'expired', 'revoked'] as const;
/** État d'un certificat. */
export type M6CertificateStatus = (typeof M6_CERTIFICATE_STATUSES)[number];
/** Schéma d'un {@link M6CertificateStatus}. */
export const m6CertificateStatusSchema = z.enum(M6_CERTIFICATE_STATUSES);

/** Origine d'une déclaration de panne (`M6ChannelOutage.source`). */
export const M6_OUTAGE_SOURCES = ['monitoring', 'hc_notice', 'fda_notice', 'user'] as const;
/** Origine d'une déclaration de panne. */
export type M6OutageSource = (typeof M6_OUTAGE_SOURCES)[number];
/** Schéma d'un {@link M6OutageSource}. */
export const m6OutageSourceSchema = z.enum(M6_OUTAGE_SOURCES);

/** État de santé d'un canal (`M6ChannelConfig.healthStatus`). */
export const M6_CHANNEL_HEALTH_STATUSES = ['unknown', 'healthy', 'degraded', 'down'] as const;
/** État de santé d'un canal. */
export type M6ChannelHealthStatus = (typeof M6_CHANNEL_HEALTH_STATUSES)[number];
/** Schéma d'un {@link M6ChannelHealthStatus}. */
export const m6ChannelHealthStatusSchema = z.enum(M6_CHANNEL_HEALTH_STATUSES);

/** Anomalie détectée par le rapprochement quotidien (§3.1 étape 11, §9). */
export const M6_RECONCILIATION_ANOMALY_CODES = [
  'missing_mdn',
  'missing_gateway_ack',
  'missing_hc_ack_receipt',
  'unmatched_acknowledgement',
  'missing_delivery_proof',
  'missing_e2b_ack',
] as const;
/** Anomalie de rapprochement. */
export type M6ReconciliationAnomalyCode = (typeof M6_RECONCILIATION_ANOMALY_CODES)[number];
/** Schéma d'un {@link M6ReconciliationAnomalyCode}. */
export const m6ReconciliationAnomalyCodeSchema = z.enum(M6_RECONCILIATION_ANOMALY_CODES);

/** Format d'archive téléchargeable (`GET /packages/{id}/download`). */
export const M6_ARCHIVE_FORMATS = ['zip', 'targz'] as const;
/** Format d'archive. */
export type M6ArchiveFormat = (typeof M6_ARCHIVE_FORMATS)[number];
/** Schéma d'un {@link M6ArchiveFormat}. */
export const m6ArchiveFormatSchema = z.enum(M6_ARCHIVE_FORMATS);

/** Type de modèle REP importé (`POST /packages/{id}/rep-xml`, REQ-M6-015). */
export const M6_REP_TEMPLATE_KINDS = ['rt', 'pi'] as const;
/** Type de modèle REP. */
export type M6RepTemplateKind = (typeof M6_REP_TEMPLATE_KINDS)[number];
/** Schéma d'un {@link M6RepTemplateKind}. */
export const m6RepTemplateKindSchema = z.enum(M6_REP_TEMPLATE_KINDS);

/**
 * Modules autorisés à demander une soumission par `POST /api/v1/m6/submissions` (INT-02) :
 * M1 (E2B, CIOMS I), M2 (CESG + REP), M4 (rappels, pénuries, RSD), M5 (présentations
 * administratives), M7 (CAI, réponses d'inspection) ; `m6` pour une demande saisie par
 * `regulatory_affairs` dans M6 (modèle CO, demande de numéro de dossier).
 */
export const M6_SUBMISSION_SOURCE_MODULES = [
  'm1',
  'm2',
  'm4',
  'm5',
  'm6',
  'm7',
] as const satisfies readonly ModuleCode[];
/** Module source d'une demande de soumission. */
export type M6SubmissionSourceModule = (typeof M6_SUBMISSION_SOURCE_MODULES)[number];
/** Schéma d'un {@link M6SubmissionSourceModule}. */
export const m6SubmissionSourceModuleSchema = z.enum(M6_SUBMISSION_SOURCE_MODULES);

/** Expression régulière d'un numéro de dossier (§5 ; préfixe eCTD `e` à confirmer, QO M6 §15-4). */
export const M6_DOSSIER_CODE_PATTERN = /^(e\d{6}|[pdmvcq]\d{6}|f\d{7})$/;

/**
 * Canaux permis par autorité (§2, §3, §11.2) : valeurs initiales ; `M6ChannelConfig` ne peut
 * que les restreindre. Un `channelHint` hors de cette liste est refusé (`CHANNEL_NOT_ALLOWED`).
 * Canada Vigilance : jamais de courriel (REQ-M6-024). Les canaux de la CAI, du ROEB et du BSC
 * restent à confirmer (QO M6 §15-6, §15-7).
 */
export const M6_CHANNELS_BY_AUTHORITY: Readonly<
  Record<SubmissionAuthority, readonly SubmissionChannel[]>
> = {
  HC_CV: ['CVP_AS2', 'fax', 'mail'],
  HC_MHPD: ['CESG_AS2', 'CESG_USP', 'CESG_API', 'physical_media'],
  HC_PDD: ['CESG_AS2', 'CESG_USP', 'CESG_API', 'physical_media', 'email'],
  HC_OCS: ['email', 'portal', 'mail'],
  HC_ROEB: ['email', 'fax', 'mail'],
  // Courriel en repli : avis au ministre C.01.014.7 et C.01.014.71 (QO-45 ; décision
  // 2026-11-29-m4-routes-ajoutees §5).
  HC_SHORTAGES: ['portal', 'email'],
  RAMQ: ['email', 'mail'],
  INESSS: ['portal', 'email'],
  pCPA: ['email'],
  CAI: ['email', 'portal', 'mail'],
};

/** Vrai si le canal est permis pour l'autorité (table {@link M6_CHANNELS_BY_AUTHORITY}). */
export function isChannelAllowedForAuthority(
  authority: SubmissionAuthority,
  channel: SubmissionChannel,
): boolean {
  return M6_CHANNELS_BY_AUTHORITY[authority].includes(channel);
}

/** Canaux qui peuvent fonctionner en mode `direct` (connecteur ; les autres sont toujours assistés). */
export const M6_DIRECT_CAPABLE_CHANNELS: readonly SubmissionChannel[] = [
  'CESG_AS2',
  'CESG_API',
  'CVP_AS2',
  'email',
  'fax',
];

/**
 * Conditions de la barrière du mode direct (§11.1) : toutes doivent être vraies, sinon le mode
 * effectif est `package`. Un refus expose les conditions manquantes (`DIRECT_MODE_BLOCKED`).
 */
export const M6_DIRECT_MODE_GATE_CONDITIONS = [
  /** Démarche externe correspondante au statut `production`. */
  'enrollment_in_production',
  /** Certificat `active` qui expire dans plus de 7 jours (canaux AS2). */
  'certificate_active',
  /** `validationRecordId` désigne un OQ/PQ approuvé par M7 (`validation.connector.qualified`). */
  'connector_qualified',
  /** Double approbation RA + QA du passage en mode direct. */
  'dual_approval',
  /** Flag global {@link M6_DIRECT_MODE_FLAG} approuvé. */
  'direct_mode_flag',
] as const;
/** Condition de la barrière du mode direct. */
export type M6DirectModeGateCondition = (typeof M6_DIRECT_MODE_GATE_CONDITIONS)[number];
/** Schéma d'une {@link M6DirectModeGateCondition}. */
export const m6DirectModeGateConditionSchema = z.enum(M6_DIRECT_MODE_GATE_CONDITIONS);

/**
 * Flag global qui autorise toute transmission réelle (valeur prudente : absent = `false`).
 * Tant qu'il n'est pas approuvé, aucune transmission `direct` n'est possible, quel que soit le
 * canal (§11.1, « aucune transmission réelle »).
 */
export const M6_DIRECT_MODE_FLAG = 'm6.direct_mode.enabled';

/** Nombre minimal de jours de validité restante d'un certificat pour le mode direct (§11.1 b). */
export const M6_DIRECT_MODE_MIN_CERT_DAYS = 7;

/** Nombre maximal de reprises automatiques d'une erreur de transport (§3.3). */
export const M6_MAX_TRANSPORT_RETRIES = 3;

/** Heure limite de réception réputée par Santé Canada (HE ; REQ-M6-009). */
export const M6_HC_CUTOFF_LOCAL_TIME = '17:00';

/** Calendriers des jours ouvrables de Santé Canada (INT-09 ; liste des fériés à confirmer). */
export const M6_HC_BUSINESS_CALENDARS = ['CA_FED', 'ON'] as const;
