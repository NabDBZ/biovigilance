/**
 * Énumérations de M4 (rappels, pénuries, plaintes qualité, substances désignées), transcrites du
 * modèle de données `M4_rappels_penuries_rsd.md` §5. Les valeurs sont celles des `enum` Prisma
 * (ou des chaînes documentées en commentaire) ; elles sont partagées par l'API, le travailleur
 * (imports) et les événements `supply.*`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

// ───────────────────────────── Imports (§5, §11.3) ─────────────────────────────

/** Nature d'un fichier d'import (`M4ImportKind`). */
export const M4_IMPORT_KINDS = [
  'inventory_snapshot',
  'stock_movements',
  'sales',
  'customers',
  'licensor_supply',
  'demand_forecast',
  'backorders',
] as const;
/** Nature d'un fichier d'import. */
export type M4ImportKind = (typeof M4_IMPORT_KINDS)[number];
/** Schéma d'un {@link M4ImportKind}. */
export const m4ImportKindSchema = z.enum(M4_IMPORT_KINDS);

/** Source d'un lot d'import (`M4ImportSource`). */
export const M4_IMPORT_SOURCES = ['erp_api', 'sftp_file', 'manual_upload'] as const;
/** Source d'un lot d'import. */
export type M4ImportSource = (typeof M4_IMPORT_SOURCES)[number];
/** Schéma d'un {@link M4ImportSource}. */
export const m4ImportSourceSchema = z.enum(M4_IMPORT_SOURCES);

/** Statut d'un lot d'import (`M4ImportStatus`). */
export const M4_IMPORT_STATUSES = [
  'received',
  'validating',
  'rejected',
  'accepted',
  'superseded',
] as const;
/** Statut d'un lot d'import. */
export type M4ImportStatus = (typeof M4_IMPORT_STATUSES)[number];
/** Schéma d'un {@link M4ImportStatus}. */
export const m4ImportStatusSchema = z.enum(M4_IMPORT_STATUSES);

/** Gravité d'une erreur d'import (`M4ImportError.severity`). */
export const M4_IMPORT_ERROR_SEVERITIES = ['blocking', 'warning'] as const;
/** Gravité d'une erreur d'import. */
export type M4ImportErrorSeverity = (typeof M4_IMPORT_ERROR_SEVERITIES)[number];
/** Schéma d'une {@link M4ImportErrorSeverity}. */
export const m4ImportErrorSeveritySchema = z.enum(M4_IMPORT_ERROR_SEVERITIES);

/** Type de client (`M4CustomerType`). */
export const M4_CUSTOMER_TYPES = [
  'wholesaler',
  'licensed_dealer',
  'pharmacy',
  'hospital',
  'practitioner',
  'exempted_person',
  'minister',
  'public_lab',
  'licensor',
  'other',
] as const;
/** Type de client. */
export type M4CustomerType = (typeof M4_CUSTOMER_TYPES)[number];
/** Schéma d'un {@link M4CustomerType}. */
export const m4CustomerTypeSchema = z.enum(M4_CUSTOMER_TYPES);

/** Type de mouvement de stock (`M4MovementType`). */
export const M4_MOVEMENT_TYPES = [
  'receipt',
  'import',
  'sale',
  'export',
  'return_in',
  'return_out',
  'destruction',
  'loss_explained',
  'loss_unexplained',
  'theft',
  'adjustment',
  'sample',
  'quarantine_in',
  'quarantine_out',
  'transfer_out',
  'transfer_in',
] as const;
/** Type de mouvement de stock. */
export type M4MovementType = (typeof M4_MOVEMENT_TYPES)[number];
/** Schéma d'un {@link M4MovementType}. */
export const m4MovementTypeSchema = z.enum(M4_MOVEMENT_TYPES);

/** Emplacement de stock (`M4InventoryLine.location`). */
export const M4_STOCK_LOCATIONS = [
  'available',
  'vault',
  'cage',
  'quarantine',
  'returns',
  'pending_destruction',
  'in_transit',
] as const;
/** Emplacement de stock. */
export type M4StockLocation = (typeof M4_STOCK_LOCATIONS)[number];
/** Schéma d'un {@link M4StockLocation}. */
export const m4StockLocationSchema = z.enum(M4_STOCK_LOCATIONS);

/** Statut d'une prévision d'approvisionnement du concédant (`M4SupplyForecast.status`). */
export const M4_SUPPLY_FORECAST_STATUSES = [
  'planned',
  'confirmed',
  'shipped',
  'delayed',
  'cancelled',
] as const;
/** Statut d'une prévision d'approvisionnement. */
export type M4SupplyForecastStatus = (typeof M4_SUPPLY_FORECAST_STATUSES)[number];
/** Schéma d'un {@link M4SupplyForecastStatus}. */
export const m4SupplyForecastStatusSchema = z.enum(M4_SUPPLY_FORECAST_STATUSES);

// ───────────────────────────── Plaintes et ERS ─────────────────────────────

/** Statut d'une plainte (`M4ComplaintStatus`). */
export const M4_COMPLAINT_STATUSES = [
  'received',
  'triaged',
  'investigating',
  'licensor_responded',
  'under_hha',
  'capa',
  'closed',
  'cancelled',
] as const;
/** Statut d'une plainte. */
export type M4ComplaintStatus = (typeof M4_COMPLAINT_STATUSES)[number];
/** Schéma d'un {@link M4ComplaintStatus}. */
export const m4ComplaintStatusSchema = z.enum(M4_COMPLAINT_STATUSES);

/** Catégorie d'une plainte (`M4ComplaintCategory`). */
export const M4_COMPLAINT_CATEGORIES = [
  'quality_defect',
  'packaging',
  'labelling',
  'foreign_matter',
  'stability',
  'lack_of_effect',
  'counterfeit_suspected',
  'tampering_suspected',
  'missing_or_short_shipment',
  'temperature_excursion',
  'other',
] as const;
/** Catégorie d'une plainte. */
export type M4ComplaintCategory = (typeof M4_COMPLAINT_CATEGORIES)[number];
/** Schéma d'une {@link M4ComplaintCategory}. */
export const m4ComplaintCategorySchema = z.enum(M4_COMPLAINT_CATEGORIES);

/** Canal de réception d'une plainte (`M4Complaint.channel`). */
export const M4_COMPLAINT_CHANNELS = [
  'email',
  'phone',
  'web',
  'wholesaler',
  'licensor',
  'hc',
] as const;
/** Canal de réception d'une plainte. */
export type M4ComplaintChannel = (typeof M4_COMPLAINT_CHANNELS)[number];
/** Schéma d'un {@link M4ComplaintChannel}. */
export const m4ComplaintChannelSchema = z.enum(M4_COMPLAINT_CHANNELS);

/** Type de plaignant (`M4Complaint.reporterType`). */
export const M4_REPORTER_TYPES = [
  'pharmacist',
  'hospital',
  'patient',
  'wholesaler',
  'hcp',
  'other',
] as const;
/** Type de plaignant. */
export type M4ReporterType = (typeof M4_REPORTER_TYPES)[number];
/** Schéma d'un {@link M4ReporterType}. */
export const m4ReporterTypeSchema = z.enum(M4_REPORTER_TYPES);

/** Décision d'une évaluation des risques pour la santé (`M4HhaDecision`). */
export const M4_HHA_DECISIONS = ['recall', 'no_recall', 'monitor'] as const;
/** Décision d'une ERS. */
export type M4HhaDecision = (typeof M4_HHA_DECISIONS)[number];
/** Schéma d'une {@link M4HhaDecision}. */
export const m4HhaDecisionSchema = z.enum(M4_HHA_DECISIONS);

/** Origine d'une ERS (`M4HealthHazardAssessment.sourceType`). */
export const M4_HHA_SOURCE_TYPES = [
  'complaint',
  'deviation',
  'licensor_notice',
  'hc_request',
  'foreign_action',
] as const;
/** Origine d'une ERS. */
export type M4HhaSourceType = (typeof M4_HHA_SOURCE_TYPES)[number];
/** Schéma d'un {@link M4HhaSourceType}. */
export const m4HhaSourceTypeSchema = z.enum(M4_HHA_SOURCE_TYPES);

/** Probabilité (ERS). */
export const M4_HHA_PROBABILITIES = ['low', 'medium', 'high'] as const;
/** Schéma de la probabilité d'une ERS. */
export const m4HhaProbabilitySchema = z.enum(M4_HHA_PROBABILITIES);

/** Gravité (ERS). */
export const M4_HHA_SEVERITIES = ['minor', 'moderate', 'serious', 'life_threatening'] as const;
/** Schéma de la gravité d'une ERS. */
export const m4HhaSeveritySchema = z.enum(M4_HHA_SEVERITIES);

// ───────────────────────────── Rappels ─────────────────────────────

/** Classe de rappel (`M4RecallClass`, GUI-0039). */
export const M4_RECALL_CLASSES = ['I', 'II', 'III'] as const;
/** Classe de rappel. */
export type M4RecallClass = (typeof M4_RECALL_CLASSES)[number];
/** Schéma d'une {@link M4RecallClass}. */
export const m4RecallClassSchema = z.enum(M4_RECALL_CLASSES);

/** Statut d'un rappel (`M4RecallStatus`). */
export const M4_RECALL_STATUSES = [
  'decided',
  'hc_notified',
  'ready_to_launch',
  'in_progress',
  'ended',
  'final_report_submitted',
  'closed',
  'cancelled',
] as const;
/** Statut d'un rappel. */
export type M4RecallStatus = (typeof M4_RECALL_STATUSES)[number];
/** Schéma d'un {@link M4RecallStatus}. */
export const m4RecallStatusSchema = z.enum(M4_RECALL_STATUSES);

/** Niveau de distribution visé par un rappel (`M4DistributionLevel`). */
export const M4_DISTRIBUTION_LEVELS = [
  'importer',
  'distributor',
  'wholesaler',
  'retail_pharmacy',
  'hospital',
  'clinic',
  'practitioner',
  'consumer',
  'samples',
  'export',
] as const;
/** Niveau de distribution. */
export type M4DistributionLevel = (typeof M4_DISTRIBUTION_LEVELS)[number];
/** Schéma d'un {@link M4DistributionLevel}. */
export const m4DistributionLevelSchema = z.enum(M4_DISTRIBUTION_LEVELS);

/** Type de rapport à Santé Canada sur un rappel (`M4HcReportType`). */
export const M4_HC_REPORT_TYPES = [
  'initial_24h',
  'additional_info',
  'comms_prelaunch',
  'additional_comms',
  'strategy_72h',
  'preliminary_effectiveness',
  'final_30d',
  'ordered_start',
  'ordered_end',
] as const;
/** Type de rapport à Santé Canada. */
export type M4HcReportType = (typeof M4_HC_REPORT_TYPES)[number];
/** Schéma d'un {@link M4HcReportType}. */
export const m4HcReportTypeSchema = z.enum(M4_HC_REPORT_TYPES);

/** Canal d'avis à un destinataire de rappel (`M4RecallConsignee.notificationChannel`). */
export const M4_CONSIGNEE_CHANNELS = ['email', 'fax', 'phone', 'courier', 'edi'] as const;
/** Schéma du canal d'avis à un destinataire. */
export const m4ConsigneeChannelSchema = z.enum(M4_CONSIGNEE_CHANNELS);

/** Réponse d'un destinataire de rappel (`M4RecallConsignee.response`). */
export const M4_CONSIGNEE_RESPONSES = [
  'has_stock',
  'no_stock',
  'returned',
  'sub_distributed',
] as const;
/** Schéma de la réponse d'un destinataire. */
export const m4ConsigneeResponseSchema = z.enum(M4_CONSIGNEE_RESPONSES);

/** Méthode d'une vérification d'efficacité (`M4EffectivenessCheck.method`). */
export const M4_EFFECTIVENESS_METHODS = [
  'ack_tracking',
  'phone_survey',
  'site_visit',
  'third_party',
] as const;
/** Schéma de la méthode d'une vérification d'efficacité. */
export const m4EffectivenessMethodSchema = z.enum(M4_EFFECTIVENESS_METHODS);

/** Résultat d'une vérification d'efficacité (`M4EffectivenessCheck.result`). */
export const M4_EFFECTIVENESS_RESULTS = ['on_track', 'at_risk', 'complete'] as const;
/** Schéma du résultat d'une vérification d'efficacité. */
export const m4EffectivenessResultSchema = z.enum(M4_EFFECTIVENESS_RESULTS);

// ───────────────────────────── Pénuries, cessations, demandes ─────────────────────────────

/** Statut d'une pénurie (`M4ShortageStatus`). */
export const M4_SHORTAGE_STATUSES = [
  'signal',
  'dismissed',
  'confirmed',
  'posted_anticipated',
  'posted_actual',
  'avoided',
  'resolved',
  'converted_to_discontinuation',
] as const;
/** Statut d'une pénurie. */
export type M4ShortageStatus = (typeof M4_SHORTAGE_STATUSES)[number];
/** Schéma d'un {@link M4ShortageStatus}. */
export const m4ShortageStatusSchema = z.enum(M4_SHORTAGE_STATUSES);

/** Règle de déclaration d'une pénurie (`M4ShortageRule`, C.01.014.9(2)). */
export const M4_SHORTAGE_RULES = [
  'anticipated_gt_6m',
  'anticipated_le_6m',
  'unanticipated',
] as const;
/** Règle de déclaration d'une pénurie. */
export type M4ShortageRule = (typeof M4_SHORTAGE_RULES)[number];
/** Schéma d'une {@link M4ShortageRule}. */
export const m4ShortageRuleSchema = z.enum(M4_SHORTAGE_RULES);

/** Origine d'un signal de pénurie (`M4ShortageSignal.source`). */
export const M4_SHORTAGE_SIGNAL_SOURCES = [
  'forecast',
  'licensor_notice',
  'recall',
  'manual',
  'backorder',
] as const;
/** Schéma de l'origine d'un signal de pénurie. */
export const m4ShortageSignalSourceSchema = z.enum(M4_SHORTAGE_SIGNAL_SOURCES);

/** Type de changement d'une pénurie (`M4ShortageUpdate.changeType`). */
export const M4_SHORTAGE_CHANGE_TYPES = [
  'start_actual',
  'end_date_changed',
  'reason_changed',
  'resolved',
  'avoided',
  'other',
] as const;
/** Type de changement d'une pénurie. */
export type M4ShortageChangeType = (typeof M4_SHORTAGE_CHANGE_TYPES)[number];
/** Schéma d'un {@link M4ShortageChangeType}. */
export const m4ShortageChangeTypeSchema = z.enum(M4_SHORTAGE_CHANGE_TYPES);

/** Statut d'une cessation (`M4DiscontinuationStatus`). */
export const M4_DISCONTINUATION_STATUSES = [
  'decided',
  'posted',
  'effective',
  'minister_notified',
  'closed',
  'withdrawn',
] as const;
/** Statut d'une cessation. */
export type M4DiscontinuationStatus = (typeof M4_DISCONTINUATION_STATUSES)[number];
/** Schéma d'un {@link M4DiscontinuationStatus}. */
export const m4DiscontinuationStatusSchema = z.enum(M4_DISCONTINUATION_STATUSES);

/** Autorité à l'origine d'une demande (`M4AuthorityRequest.authority`). */
export const M4_REQUESTING_AUTHORITIES = ['HC_ROEB', 'HC_SHORTAGES', 'MSSS_RAMQ'] as const;
/** Autorité à l'origine d'une demande. */
export type M4RequestingAuthority = (typeof M4_REQUESTING_AUTHORITIES)[number];
/** Schéma d'une {@link M4RequestingAuthority}. */
export const m4RequestingAuthoritySchema = z.enum(M4_REQUESTING_AUTHORITIES);

/** Base légale d'une demande d'une autorité (`M4AuthorityRequest.basis`). */
export const M4_AUTHORITY_REQUEST_BASES = [
  'C.01.014.93',
  'A-29.01_60.0.6',
  'C.01.051(2)',
  'GUI-0039_prelim',
  // Avis du ministre (REQ-M4-034) : suspension des ententes d'approvisionnement préférentielles
  // (art. 60.0.5 : approvisionner tout pharmacien qui en fait la demande) et médicament de
  // substitution autorisé par la Régie (art. 60.1). Consignés « pendant l'avis », sans échéance.
  'A-29.01_60.0.5',
  'A-29.01_60.1',
] as const;
/** Base légale d'une demande. */
export type M4AuthorityRequestBasis = (typeof M4_AUTHORITY_REQUEST_BASES)[number];
/** Schéma d'une {@link M4AuthorityRequestBasis}. */
export const m4AuthorityRequestBasisSchema = z.enum(M4_AUTHORITY_REQUEST_BASES);

// ───────────────────────────── Substances désignées (RSD) ─────────────────────────────

/** Type d'incident RSD (`M4RsdIncidentType`). */
export const M4_RSD_INCIDENT_TYPES = [
  'theft',
  'unexplained_loss',
  'explained_loss',
  'inventory_discrepancy',
  'transit_loss',
  'licence_permit_loss',
  'suspicious_transaction',
  'undetermined',
] as const;
/** Type d'incident RSD. */
export type M4RsdIncidentType = (typeof M4_RSD_INCIDENT_TYPES)[number];
/** Schéma d'un {@link M4RsdIncidentType}. */
export const m4RsdIncidentTypeSchema = z.enum(M4_RSD_INCIDENT_TYPES);

/** Statut d'un incident RSD (`M4RsdIncidentStatus` ; `not_applicable` : INT-05). */
export const M4_RSD_INCIDENT_STATUSES = [
  'detected',
  'qualified',
  'police_reported',
  'hc_reported',
  'recorded',
  'investigated',
  'amendment_submitted',
  'closed',
  'not_applicable',
] as const;
/** Statut d'un incident RSD. */
export type M4RsdIncidentStatus = (typeof M4_RSD_INCIDENT_STATUSES)[number];
/** Schéma d'un {@link M4RsdIncidentStatus}. */
export const m4RsdIncidentStatusSchema = z.enum(M4_RSD_INCIDENT_STATUSES);

/** Canal de déclaration d'un incident RSD à Santé Canada (`M4RsdIncident.hcChannel`). */
export const M4_RSD_HC_CHANNELS = ['portal', 'pdf_email', 'email'] as const;
/** Schéma du canal de déclaration d'un incident RSD. */
export const m4RsdHcChannelSchema = z.enum(M4_RSD_HC_CHANNELS);

/** Statut d'un rapport mensuel RSD (`M4MonthlyReportStatus`). */
export const M4_MONTHLY_REPORT_STATUSES = [
  'scheduled',
  'draft_generated',
  'reconciling',
  'ready_for_signature',
  'signed',
  'submitted',
  'revision_required',
  'resubmitted',
] as const;
/** Statut d'un rapport mensuel RSD. */
export type M4MonthlyReportStatus = (typeof M4_MONTHLY_REPORT_STATUSES)[number];
/** Schéma d'un {@link M4MonthlyReportStatus}. */
export const m4MonthlyReportStatusSchema = z.enum(M4_MONTHLY_REPORT_STATUSES);

/** Statut d'une destruction (`M4DestructionStatus`). */
export const M4_DESTRUCTION_STATUSES = [
  'planned',
  'request_drafted',
  'request_signed',
  'request_sent',
  'authorized',
  'refused',
  'scheduled',
  'performed',
  'declaration_signed',
  'recorded',
] as const;
/** Statut d'une destruction. */
export type M4DestructionStatus = (typeof M4_DESTRUCTION_STATUSES)[number];
/** Schéma d'un {@link M4DestructionStatus}. */
export const m4DestructionStatusSchema = z.enum(M4_DESTRUCTION_STATUSES);

/** Mode de destruction (`M4Destruction.mode`). */
export const M4_DESTRUCTION_MODES = [
  'onsite',
  'offsite_vendor',
  'sale_to_destruction_dealer',
] as const;
/** Mode de destruction. */
export type M4DestructionMode = (typeof M4_DESTRUCTION_MODES)[number];
/** Schéma d'un {@link M4DestructionMode}. */
export const m4DestructionModeSchema = z.enum(M4_DESTRUCTION_MODES);

/** Origine d'une ligne de destruction (`M4DestructionLine.origin`). */
export const M4_DESTRUCTION_ORIGINS = [
  'return',
  'recall',
  'expired',
  'damaged',
  'quarantine',
  'sample',
] as const;
/** Schéma de l'origine d'une ligne de destruction. */
export const m4DestructionOriginSchema = z.enum(M4_DESTRUCTION_ORIGINS);

/** Registres RSD exportables (RSD art. 75 à 84 ; `GET /rsd/registers/{kind}`). */
export const M4_RSD_REGISTER_KINDS = [
  'receipts',
  'sales',
  'storage',
  'orders',
  'shipments',
  'explained_losses',
  'destructions',
  'returns',
] as const;
/** Registre RSD exportable. */
export type M4RsdRegisterKind = (typeof M4_RSD_REGISTER_KINDS)[number];
/** Schéma d'un {@link M4RsdRegisterKind}. */
export const m4RsdRegisterKindSchema = z.enum(M4_RSD_REGISTER_KINDS);

/** Unité d'une ligne du rapport mensuel (`M4RsdMonthlyReportLine.unit`). */
export const M4_REPORT_UNITS = ['units', 'mg'] as const;
/** Schéma de l'unité d'une ligne du rapport mensuel. */
export const m4ReportUnitSchema = z.enum(M4_REPORT_UNITS);

// ───────────────────────────── Retours et commandes écrites ─────────────────────────────

/** Statut d'un retour (`M4ReturnStatus`). */
export const M4_RETURN_STATUSES = [
  'requested',
  'authorized',
  'in_transit',
  'received',
  'quarantined',
  'qa_decided',
  'restocked',
  'pending_destruction',
  'returned_to_licensor',
  'closed',
] as const;
/** Statut d'un retour. */
export type M4ReturnStatus = (typeof M4_RETURN_STATUSES)[number];
/** Schéma d'un {@link M4ReturnStatus}. */
export const m4ReturnStatusSchema = z.enum(M4_RETURN_STATUSES);

/** Type de retour (`M4Return.type`). */
export const M4_RETURN_TYPES = [
  'commercial',
  'recall',
  'expired',
  'damaged',
  'shipping_error',
] as const;
/** Type de retour. */
export type M4ReturnType = (typeof M4_RETURN_TYPES)[number];
/** Schéma d'un {@link M4ReturnType}. */
export const m4ReturnTypeSchema = z.enum(M4_RETURN_TYPES);

/** Disposition d'un retour décidée par l'AQ (`M4Return.disposition`). */
export const M4_RETURN_DISPOSITIONS = ['restock', 'destroy', 'return_to_licensor'] as const;
/** Disposition d'un retour. */
export type M4ReturnDisposition = (typeof M4_RETURN_DISPOSITIONS)[number];
/** Schéma d'une {@link M4ReturnDisposition}. */
export const m4ReturnDispositionSchema = z.enum(M4_RETURN_DISPOSITIONS);

/** Base légale d'une commande écrite (`M4WrittenOrder.basis` ; Q7, Q8 de M4 §15). */
export const M4_WRITTEN_ORDER_BASES = [
  'RSD_92',
  'RSD_56',
  'to_confirm_hospital',
  'to_confirm_practitioner',
] as const;
/** Base légale d'une commande écrite. */
export type M4WrittenOrderBasis = (typeof M4_WRITTEN_ORDER_BASES)[number];
/** Schéma d'une {@link M4WrittenOrderBasis}. */
export const m4WrittenOrderBasisSchema = z.enum(M4_WRITTEN_ORDER_BASES);

// ───────────────────────────── Erreurs métier (§7) ─────────────────────────────

/** Codes d'erreur métier de l'API M4 et leur statut HTTP (M4 §7). */
export const M4_ERROR_HTTP_STATUS = {
  M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY: 409,
  M4_TYPE1_NON_RESPONDERS: 409,
  M4_MONTHLY_UNRECONCILED_VARIANCE: 409,
  M4_DESTRUCTION_NOT_AUTHORIZED: 409,
  M4_WITNESS_NOT_QUALIFIED: 422,
  M4_KNOWLEDGE_AFTER_CREATION: 422,
  M4_RETURN_MISSING_WRITTEN_ORDER: 422,
  M4_EXPLAINED_LOSS_OVER_THRESHOLD: 422,
} as const;
/** Code d'erreur métier de M4. */
export type M4ErrorCode = keyof typeof M4_ERROR_HTTP_STATUS;
/** Liste des codes d'erreur métier de M4. */
export const M4_ERROR_CODES = Object.keys(M4_ERROR_HTTP_STATUS) as M4ErrorCode[];
/** Schéma d'un {@link M4ErrorCode}. */
export const m4ErrorCodeSchema = z.enum(M4_ERROR_CODES as [M4ErrorCode, ...M4ErrorCode[]]);
