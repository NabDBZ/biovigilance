/**
 * Règles de signature des instantanés de M4, déclarées à `@biovigil/esign` par le module
 * propriétaire (lot M4-25, montage sur la pile réelle) : type d'entité, signification et
 * permission exigée du signataire. Les contrôles plus fins (personne désignée RQ/RQS, témoins
 * distincts, séparation des tâches, responsable AQ) restent dans les services du domaine.
 *
 * Sans ces règles, `PrismaEsignService` refuse tout défi de M4 (`esign.errors.no_signing_rule`).
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Règle de signature d'un instantané de M4. */
export interface M4SigningRule {
  entityModule: 'm4';
  entityType: string;
  meaning: SignatureMeaning;
  permission: string;
}

const rule = (
  entityType: string,
  meaning: SignatureMeaning,
  permission: string,
): M4SigningRule => ({ entityModule: 'm4', entityType, meaning, permission });

/** Règles de M4 (une par type d'entité et signification signés par les services). */
export const M4_SIGNING_RULES: readonly M4SigningRule[] = [
  // Plaintes et ERS.
  rule('complaint', 'approved', 'm4.complaint.close'),
  rule('hha', 'approved', 'm4.hha.decide'),
  // Rappels : gel des destinataires, lancement, fin, clôture (approved).
  rule('recall', 'approved', 'm4.recall.manage'),
  // Pénuries et cessations.
  rule('shortage', 'reviewed', 'm4.shortage.dismiss'),
  rule('discontinuation', 'authored', 'm4.discontinuation.manage'),
  // Incidents RSD (sans objet, modification, clôture) et seuils de perte explicable.
  rule('rsd_incident', 'approved', 'm4.rsd_incident.report'),
  rule('rsd_threshold', 'authored', 'm4.rsd_threshold.author'),
  rule('rsd_threshold', 'approved', 'm4.rsd_threshold.approve'),
  // Inventaires physiques et rapports mensuels.
  rule('rsd_count', 'authored', 'm4.rsd_count.sign'),
  rule('rsd_monthly_report', 'authored', 'm4.rsd_monthly_report.submit'),
  // Destructions : demande (RQ/RQS) et déclaration commune des témoins.
  rule('destruction', 'authored', 'm4.destruction.request'),
  rule('destruction', 'witnessed', 'm4.destruction.witness'),
  // Retours et commandes écrites.
  rule('return', 'approved', 'm4.return.qa_decide'),
  rule('written_order', 'approved', 'm4.written_order.sign'),
];
