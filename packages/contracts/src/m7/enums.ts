/**
 * Énumérations de M7 (validation, qualité, formation, inspection, confidentialité, continuité),
 * transcrites du modèle de données `M7_qualite_validation.md` §5 : `enum` Prisma et chaînes
 * documentées en commentaire (statuts, catégories), ainsi que les états des machines du §3.
 *
 * @packageDocumentation
 */
import { z } from 'zod';

const e = <const T extends readonly [string, ...string[]]>(values: T) => ({
  values,
  schema: z.enum(values),
});

const riskClass = e(['high', 'medium', 'low']);
/** `M7RiskClass`. */
export const M7_RISK_CLASSES = riskClass.values;
/** Classe de risque. */
export type M7RiskClass = (typeof M7_RISK_CLASSES)[number];
/** Schéma de `M7RiskClass`. */
export const m7RiskClassSchema = riskClass.schema;

const gamp = e(['cat1', 'cat3', 'cat4', 'cat5']);
/** `M7GampCategory`. */
export const M7_GAMP_CATEGORIES = gamp.values;
/** Catégorie GAMP 5. */
export type M7GampCategory = (typeof M7_GAMP_CATEGORIES)[number];
/** Schéma de `M7GampCategory`. */
export const m7GampCategorySchema = gamp.schema;

const testType = e(['iq', 'oq', 'pq', 'unit', 'e2e', 'acceptance', 'manual']);
/** `M7TestType`. */
export const M7_TEST_TYPES = testType.values;
/** Type de test. */
export type M7TestType = (typeof M7_TEST_TYPES)[number];
/** Schéma de `M7TestType`. */
export const m7TestTypeSchema = testType.schema;

const testResult = e(['pass', 'fail', 'blocked', 'not_run']);
/** `M7TestResult`. */
export const M7_TEST_RESULTS = testResult.values;
/** Résultat de test. */
export type M7TestResult = (typeof M7_TEST_RESULTS)[number];
/** Schéma de `M7TestResult`. */
export const m7TestResultSchema = testResult.schema;

const reqStatus = e(['confirmed', 'to_confirm', 'withdrawn']);
/** `M7ReqStatus`. */
export const M7_REQ_STATUSES = reqStatus.values;
/** Statut d'une exigence. */
export type M7ReqStatus = (typeof M7_REQ_STATUSES)[number];
/** Schéma de `M7ReqStatus`. */
export const m7ReqStatusSchema = reqStatus.schema;

const validationStatus = e(['not_validated', 'validated', 'revalidation_required', 'retired']);
/** `M7SystemInventoryItem.validationStatus`. */
export const M7_SYSTEM_VALIDATION_STATUSES = validationStatus.values;
/** Statut de validation d'un système. */
export type M7SystemValidationStatus = (typeof M7_SYSTEM_VALIDATION_STATUSES)[number];
/** Schéma d'un {@link M7SystemValidationStatus}. */
export const m7SystemValidationStatusSchema = validationStatus.schema;

const environment = e(['ci', 'validation', 'production']);
/** Environnement d'exécution d'un test (`production` = essais de fumée). */
export const M7_ENVIRONMENTS = environment.values;
/** Environnement. */
export type M7Environment = (typeof M7_ENVIRONMENTS)[number];
/** Schéma d'un {@link M7Environment}. */
export const m7EnvironmentSchema = environment.schema;

const releaseStatus = e(['candidate', 'validated', 'released', 'rejected', 'rolled_back']);
/** `M7Release.status`. */
export const M7_RELEASE_STATUSES = releaseStatus.values;
/** Statut d'une version. */
export type M7ReleaseStatus = (typeof M7_RELEASE_STATUSES)[number];
/** Schéma d'un {@link M7ReleaseStatus}. */
export const m7ReleaseStatusSchema = releaseStatus.schema;

const changeCategory = e(['minor', 'major', 'emergency', 'configuration', 'infrastructure']);
/** `M7ChangeRequest.category`. */
export const M7_CHANGE_CATEGORIES = changeCategory.values;
/** Catégorie de changement. */
export type M7ChangeCategory = (typeof M7_CHANGE_CATEGORIES)[number];
/** Schéma d'un {@link M7ChangeCategory}. */
export const m7ChangeCategorySchema = changeCategory.schema;

const changeStatus = e([
  'draft',
  'impact_assessment',
  'pending_approval',
  'approved',
  'rejected',
  'verified',
  'implemented',
  'closed',
  'emergency_implemented',
]);
/** `M7ChangeRequest.status` (§3.2). */
export const M7_CHANGE_STATUSES = changeStatus.values;
/** Statut d'un changement. */
export type M7ChangeStatus = (typeof M7_CHANGE_STATUSES)[number];
/** Schéma d'un {@link M7ChangeStatus}. */
export const m7ChangeStatusSchema = changeStatus.schema;

const changeAction = e(['submit', 'approve', 'reject', 'verify', 'implement', 'close']);
/** Actions sur un changement (§7). */
export const M7_CHANGE_ACTIONS = changeAction.values;
/** Action sur un changement. */
export type M7ChangeAction = (typeof M7_CHANGE_ACTIONS)[number];
/** Schéma d'un {@link M7ChangeAction}. */
export const m7ChangeActionSchema = changeAction.schema;

const deviationSource = e([
  'process',
  'validation',
  'audit',
  'inspection',
  'continuity',
  'system_incident',
]);
/** `M7Deviation.source`. */
export const M7_DEVIATION_SOURCES = deviationSource.values;
/** Source d'une déviation. */
export type M7DeviationSource = (typeof M7_DEVIATION_SOURCES)[number];
/** Schéma d'un {@link M7DeviationSource}. */
export const m7DeviationSourceSchema = deviationSource.schema;

const deviationStatus = e([
  'opened',
  'under_investigation',
  'capa_required',
  'closed_no_capa',
  'closed',
]);
/** `M7Deviation.status` (§3.3). */
export const M7_DEVIATION_STATUSES = deviationStatus.values;
/** Statut d'une déviation. */
export type M7DeviationStatus = (typeof M7_DEVIATION_STATUSES)[number];
/** Schéma d'un {@link M7DeviationStatus}. */
export const m7DeviationStatusSchema = deviationStatus.schema;

const capaStatus = e([
  'planned',
  'in_progress',
  'implemented',
  'effectiveness_check',
  'closed',
  'reopened',
]);
/** `M7Capa.status` (§3.3). */
export const M7_CAPA_STATUSES = capaStatus.values;
/** Statut d'une CAPA. */
export type M7CapaStatus = (typeof M7_CAPA_STATUSES)[number];
/** Schéma d'un {@link M7CapaStatus}. */
export const m7CapaStatusSchema = capaStatus.schema;

const capaSource = e([
  'deviation',
  'audit',
  'inspection',
  'periodic_review',
  'privacy_incident',
  'complaint',
]);
/** `M7Capa.sourceType`. */
export const M7_CAPA_SOURCE_TYPES = capaSource.values;
/** Origine d'une CAPA. */
export type M7CapaSourceType = (typeof M7_CAPA_SOURCE_TYPES)[number];
/** Schéma d'un {@link M7CapaSourceType}. */
export const m7CapaSourceTypeSchema = capaSource.schema;

const sopFamily = e(['PV', 'QA', 'CSV', 'RSD', 'RA', 'PRP']);
/** `M7Sop.family`. */
export const M7_SOP_FAMILIES = sopFamily.values;
/** Famille de PNF. */
export type M7SopFamily = (typeof M7_SOP_FAMILIES)[number];
/** Schéma d'un {@link M7SopFamily}. */
export const m7SopFamilySchema = sopFamily.schema;

const sopStatus = e(['planned', 'draft', 'effective', 'under_revision', 'retired']);
/** `M7Sop.status`. */
export const M7_SOP_STATUSES = sopStatus.values;
/** Statut d'une PNF. */
export type M7SopStatus = (typeof M7_SOP_STATUSES)[number];
/** Schéma d'un {@link M7SopStatus}. */
export const m7SopStatusSchema = sopStatus.schema;

const trainingStatus = e(['assigned', 'completed', 'overdue', 'waived']);
/** `M7TrainingAssignment.status`. */
export const M7_TRAINING_STATUSES = trainingStatus.values;
/** Statut d'une attribution de formation. */
export type M7TrainingStatus = (typeof M7_TRAINING_STATUSES)[number];
/** Schéma d'un {@link M7TrainingStatus}. */
export const m7TrainingStatusSchema = trainingStatus.schema;

const trainingMethod = e(['read_and_understand', 'session', 'quiz', 'practical']);
/** `M7TrainingAssignment.method`. */
export const M7_TRAINING_METHODS = trainingMethod.values;
/** Méthode de formation. */
export type M7TrainingMethod = (typeof M7_TRAINING_METHODS)[number];
/** Schéma d'un {@link M7TrainingMethod}. */
export const m7TrainingMethodSchema = trainingMethod.schema;

const supplierService = e([
  'hosting',
  'idp',
  'email',
  'fax',
  'as2',
  'pv_vendor',
  'licensor',
  'cmo',
  '3pl',
]);
/** `M7Supplier.serviceType`. */
export const M7_SUPPLIER_SERVICE_TYPES = supplierService.values;
/** Service d'un fournisseur. */
export type M7SupplierServiceType = (typeof M7_SUPPLIER_SERVICE_TYPES)[number];
/** Schéma d'un {@link M7SupplierServiceType}. */
export const m7SupplierServiceTypeSchema = supplierService.schema;

const qualificationStatus = e(['pending', 'qualified', 'conditional', 'disqualified']);
/** `M7Supplier.qualificationStatus`. */
export const M7_SUPPLIER_QUALIFICATION_STATUSES = qualificationStatus.values;
/** Statut de qualification d'un fournisseur. */
export type M7SupplierQualificationStatus = (typeof M7_SUPPLIER_QUALIFICATION_STATUSES)[number];
/** Schéma d'un {@link M7SupplierQualificationStatus}. */
export const m7SupplierQualificationStatusSchema = qualificationStatus.schema;

const auditType = e(['internal', 'supplier', 'partner_pv']);
/** `M7Audit.type`. */
export const M7_AUDIT_TYPES = auditType.values;
/** Type d'audit. */
export type M7AuditType = (typeof M7_AUDIT_TYPES)[number];
/** Schéma d'un {@link M7AuditType}. */
export const m7AuditTypeSchema = auditType.schema;

const findingSeverity = e(['critical', 'major', 'minor']);
/** `M7AuditFinding.severity` (aligné GUI-0063). */
export const M7_FINDING_SEVERITIES = findingSeverity.values;
/** Gravité d'un constat. */
export type M7FindingSeverity = (typeof M7_FINDING_SEVERITIES)[number];
/** Schéma d'un {@link M7FindingSeverity}. */
export const m7FindingSeveritySchema = findingSeverity.schema;

const inspectionAuthority = e(['HC_GVP', 'HC_GMP', 'HC_OCS', 'other']);
/** `M7InspectionEvent.authority`. */
export const M7_INSPECTION_AUTHORITIES = inspectionAuthority.values;
/** Autorité d'inspection. */
export type M7InspectionAuthority = (typeof M7_INSPECTION_AUTHORITIES)[number];
/** Schéma d'un {@link M7InspectionAuthority}. */
export const m7InspectionAuthoritySchema = inspectionAuthority.schema;

const inspectionStatus = e([
  'announced',
  'in_progress',
  'exit_notice_received',
  'responded',
  'closed',
]);
/** `M7InspectionEvent.status` (§3.5). */
export const M7_INSPECTION_STATUSES = inspectionStatus.values;
/** Statut d'une inspection. */
export type M7InspectionStatus = (typeof M7_INSPECTION_STATUSES)[number];
/** Schéma d'un {@link M7InspectionStatus}. */
export const m7InspectionStatusSchema = inspectionStatus.schema;

const continuityLevel = e(['N1', 'N2', 'N3']);
/** `M7ContinuityActivation.level` (§3.6). */
export const M7_CONTINUITY_LEVELS = continuityLevel.values;
/** Niveau de continuité. */
export type M7ContinuityLevel = (typeof M7_CONTINUITY_LEVELS)[number];
/** Schéma d'un {@link M7ContinuityLevel}. */
export const m7ContinuityLevelSchema = continuityLevel.schema;

const continuityTestType = e(['tabletop', 'technical', 'full']);
/** `M7ContinuityTest.type`. */
export const M7_CONTINUITY_TEST_TYPES = continuityTestType.values;
/** Type de test de continuité. */
export type M7ContinuityTestType = (typeof M7_CONTINUITY_TEST_TYPES)[number];
/** Schéma d'un {@link M7ContinuityTestType}. */
export const m7ContinuityTestTypeSchema = continuityTestType.schema;

const efvpTrigger = e(['new_system', 'redesign', 'outside_quebec', 'new_supplier', 'new_purpose']);
/** `M7PrivacyImpactAssessment.trigger`. */
export const M7_EFVP_TRIGGERS = efvpTrigger.values;
/** Déclencheur d'une EFVP. */
export type M7EfvpTrigger = (typeof M7_EFVP_TRIGGERS)[number];
/** Schéma d'un {@link M7EfvpTrigger}. */
export const m7EfvpTriggerSchema = efvpTrigger.schema;

const efvpConclusion = e(['adequate', 'adequate_with_measures', 'not_adequate']);
/** `M7PrivacyImpactAssessment.conclusion`. */
export const M7_EFVP_CONCLUSIONS = efvpConclusion.values;
/** Conclusion d'une EFVP. */
export type M7EfvpConclusion = (typeof M7_EFVP_CONCLUSIONS)[number];
/** Schéma d'un {@link M7EfvpConclusion}. */
export const m7EfvpConclusionSchema = efvpConclusion.schema;

const efvpStatus = e(['draft', 'in_review', 'approved', 'superseded']);
/** `M7PrivacyImpactAssessment.status`. */
export const M7_EFVP_STATUSES = efvpStatus.values;
/** Statut d'une EFVP. */
export type M7EfvpStatus = (typeof M7_EFVP_STATUSES)[number];
/** Schéma d'un {@link M7EfvpStatus}. */
export const m7EfvpStatusSchema = efvpStatus.schema;

const incidentStatus = e([
  'reported',
  'contained',
  'assessed_low',
  'assessed_serious',
  'notified',
  'closed',
]);
/** `M7PrivacyIncident.status` (§3.4). */
export const M7_PRIVACY_INCIDENT_STATUSES = incidentStatus.values;
/** Statut d'un incident de confidentialité. */
export type M7PrivacyIncidentStatus = (typeof M7_PRIVACY_INCIDENT_STATUSES)[number];
/** Schéma d'un {@link M7PrivacyIncidentStatus}. */
export const m7PrivacyIncidentStatusSchema = incidentStatus.schema;

const noticeRecipient = e(['cai', 'person', 'public', 'other_body']);
/** `M7PrivacyNotice.recipient`. */
export const M7_PRIVACY_NOTICE_RECIPIENTS = noticeRecipient.values;
/** Destinataire d'un avis. */
export type M7PrivacyNoticeRecipient = (typeof M7_PRIVACY_NOTICE_RECIPIENTS)[number];
/** Schéma d'un {@link M7PrivacyNoticeRecipient}. */
export const m7PrivacyNoticeRecipientSchema = noticeRecipient.schema;

const periodicConclusion = e(['remains_validated', 'actions_required', 'revalidation_required']);
/** `M7PeriodicReview.conclusion`. */
export const M7_PERIODIC_REVIEW_CONCLUSIONS = periodicConclusion.values;
/** Conclusion d'une revue périodique. */
export type M7PeriodicReviewConclusion = (typeof M7_PERIODIC_REVIEW_CONCLUSIONS)[number];
/** Schéma d'un {@link M7PeriodicReviewConclusion}. */
export const m7PeriodicReviewConclusionSchema = periodicConclusion.schema;

const reviewKind = e(['periodic_review', 'audit_trail_review', 'access_review', 'restore_test']);
/** Nature d'une revue d'exploitation (`/periodic-reviews`, `/audit-trail-reviews`…). */
export const M7_REVIEW_KINDS = reviewKind.values;
/** Nature d'une revue d'exploitation. */
export type M7ReviewKind = (typeof M7_REVIEW_KINDS)[number];
/** Schéma d'un {@link M7ReviewKind}. */
export const m7ReviewKindSchema = reviewKind.schema;
