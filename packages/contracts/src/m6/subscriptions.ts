/**
 * Abonnements de M6 aux événements d'autres modules (« déclaration des deux côtés »,
 * `04_registres_transverses.md` §3.2 règle 3).
 *
 * - Colonne 3 (déjà déclarés) : `core.deadline.escalated`, `core.deadline.reminder_sent`,
 *   `validation.connector.qualified` (M6 §8).
 * - Colonne 4 (annoncés par l'émetteur) : M6-02 ajoute les 4 abonnements utiles ci-dessous ; les
 *   10 autres sont retirés du registre (`docs/contract-requests/2026-11-28-m6-abonnements.md`,
 *   M0-59b) : une soumission naît de `POST /api/v1/m6/submissions` (INT-02), jamais d'un
 *   événement amont.
 *
 * @packageDocumentation
 */
import type { EventSubscriptionDef } from '../manifest.js';

/** Abonnement de M6 et son effet (documentation du §8 de la spec). */
export interface M6SubscriptionDef extends EventSubscriptionDef {
  /** Effet dans M6. */
  effect: string;
  /** Colonne du registre 04 §3.3 qui désigne M6 : 3 (déclaré) ou 4 (annoncé, ajouté par M6-02). */
  registryColumn: 3 | 4;
}

/** Abonnements déclarés par M6. */
export const M6_SUBSCRIPTIONS: readonly M6SubscriptionDef[] = [
  {
    consumer: 'm6.cutoff_risk_on_escalation',
    event: 'core.deadline.escalated',
    effect: 'Réévalue M6_CUTOFF_RISK pour la Submission dont deadlineId est l’échéance escaladée',
    registryColumn: 3,
  },
  {
    consumer: 'm6.cutoff_risk_on_reminder',
    event: 'core.deadline.reminder_sent',
    effect: 'Réévalue M6_CUTOFF_RISK pour la Submission dont deadlineId est l’échéance rappelée',
    registryColumn: 3,
  },
  {
    consumer: 'm6.direct_mode_gate',
    event: 'validation.connector.qualified',
    effect:
      'Inscrit validationRecordId sur M6ChannelConfig (condition connector_qualified de la barrière §11.1) ; ne passe jamais seul un canal en mode direct',
    registryColumn: 3,
  },
  {
    consumer: 'm6.source_version_status',
    event: 'core.document_version.status_changed',
    effect:
      'Paquet non signé dont une version source devient obsolète ou remplacée : constat bloquant BV-SRC-01 et retour à draft',
    registryColumn: 4,
  },
  {
    consumer: 'm6.e2b_submitted_signature',
    event: 'core.signature.applied',
    effect:
      'Signature submitted d’un message E2B dans M1 : rattachée à la Submission (INT-04, pas de seconde signature dans M6)',
    registryColumn: 4,
  },
  {
    consumer: 'm6.dossier_authorization_status',
    event: 'homologation.authorization.status_changed',
    effect:
      'Autorisation annulée ou suspendue : alerte sur les transmissions en file du dossier rattaché (dossierNumber)',
    registryColumn: 4,
  },
  {
    consumer: 'm6.regchange_validation_rules',
    event: 'regwatch.regchange.assessed',
    effect:
      'Changement réglementaire évalué qui touche m6 (affectedModules) : tâche de revue des catalogues de règles de validation et des modèles REP',
    registryColumn: 4,
  },
];

/**
 * Événements de la colonne 4 dont M6 a été retiré (demande M6-02 acceptée, registre corrigé par
 * M0-59b) : aucun effet dans M6, les demandes de transmission arrivent par l'API (INT-02) et le
 * détail se lit par l'API.
 */
export const M6_SUBSCRIPTIONS_REMOVED: readonly string[] = [
  'homologation.authorization.created',
  'homologation.authorization.issued',
  'homologation.authorization.updated',
  'regwatch.regchange.detected',
  'regwatch.regchange.closed',
  'supply.discontinuation.decided',
  'supply.discontinuation.minister_notified',
  'supply.discontinuation.posted',
  'supply.recall.decided',
  'supply.rsd_monthly_report.submitted',
];

/**
 * Retraits encore demandés : aucun depuis `@biovigil/contracts` 0.2.0 (voir
 * {@link M6_SUBSCRIPTIONS_REMOVED}).
 */
export const M6_SUBSCRIPTIONS_REMOVAL_REQUESTED: readonly string[] = [];
