/**
 * Machine à états du cas (`IcsrCase.status`, spec §3.3) — table pure, testée de façon exhaustive.
 *
 * Chaque transition porte : l'événement déclencheur, le mode (`manual` par l'API de transition,
 * `signature` par une signature électronique, `version` par la création d'une nouvelle version,
 * `system` par un acteur système — M6, ACK), la permission exigée et les contrôles appliqués par le
 * service (§3.3, colonne « Contrôle »).
 *
 * @packageDocumentation
 */
import type { CaseStatus, VersionStatus } from '@biovigil/contracts/m1';

/** Mode de déclenchement d'une transition. */
export type TransitionMode = 'manual' | 'signature' | 'version' | 'system';

/** Contrôle appliqué par le service avant la transition. */
export type TransitionGuard =
  | 'e2b_required_fields'
  | 'meddra_fully_coded'
  | 'reportability_recorded'
  | 'causality_and_narrative'
  | 'reason_required'
  | 'locked_reportable'
  | 'locked_not_reportable'
  | 'justification_required';

/** Transition du §3.3. */
export interface CaseTransitionDef {
  from: CaseStatus;
  to: CaseStatus;
  event: string;
  mode: TransitionMode;
  /** Permission M1 exigée (`null` : acteur système seulement). */
  permission: string | null;
  guards: readonly TransitionGuard[];
}

const t = (
  from: CaseStatus,
  to: CaseStatus,
  event: string,
  mode: TransitionMode,
  permission: string | null,
  guards: TransitionGuard[] = [],
): CaseTransitionDef => ({ from, to, event, mode, permission, guards });

/** Table des transitions du §3.3 (création depuis un intake : état initial `data_entry`). */
export const CASE_TRANSITIONS: readonly CaseTransitionDef[] = [
  t('data_entry', 'coding', 'saisie terminée', 'manual', 'm1.case.transition', [
    'e2b_required_fields',
  ]),
  t('coding', 'triage', 'codage terminé', 'manual', 'm1.case.code', ['meddra_fully_coded']),
  t('triage', 'medical_review', 'triage confirmé', 'manual', 'm1.assessment.confirm', [
    'reportability_recorded',
  ]),
  t('medical_review', 'approval', 'revue signée (reviewed)', 'signature', 'm1.case.review_sign', [
    'causality_and_narrative',
  ]),
  t('medical_review', 'data_entry', 'renvoi', 'manual', 'm1.assessment.confirm', [
    'reason_required',
  ]),
  t(
    'approval',
    'closed_pending_followup',
    'approuvé, non déclarable',
    'signature',
    'm1.case.approve',
    ['locked_not_reportable'],
  ),
  t('approval', 'submission_pending', 'approuvé, déclarable', 'signature', 'm1.case.approve', [
    'locked_reportable',
  ]),
  t('submission_pending', 'submitted', 'M6 confirme l’envoi', 'system', null),
  t('submitted', 'acknowledged', 'ACK AA/CA', 'system', null),
  t('submitted', 'submission_rejected', 'ACK AE/AR/CR', 'system', null),
  t(
    'submission_rejected',
    'submission_pending',
    'correction et nouvel envoi',
    'manual',
    'm1.message.submit',
    ['reason_required'],
  ),
  t(
    'acknowledged',
    'data_entry',
    'suivi ou amendement (nouvelle version)',
    'version',
    'm1.case.edit',
  ),
  t(
    'closed_pending_followup',
    'data_entry',
    'suivi ou amendement (nouvelle version)',
    'version',
    'm1.case.edit',
  ),
  t(
    'acknowledged',
    'nullification_pending',
    'doublon ou cas erroné confirmé',
    'manual',
    'm1.case.nullify',
    ['reason_required'],
  ),
  t('nullification_pending', 'nullified', 'ACK de l’annulation', 'system', null),
  t('acknowledged', 'closed', 'suivi terminé ou arrêté', 'manual', 'm1.case.transition', [
    'justification_required',
  ]),
  t(
    'closed_pending_followup',
    'closed',
    'suivi terminé ou arrêté',
    'manual',
    'm1.case.transition',
    ['justification_required'],
  ),
  t('closed', 'data_entry', 'nouveau renseignement (réouverture)', 'version', 'm1.case.edit'),
];

/** Transition du §3.3 entre deux états, ou `undefined`. */
export function findTransition(from: CaseStatus, to: CaseStatus): CaseTransitionDef | undefined {
  return CASE_TRANSITIONS.find((d) => d.from === from && d.to === to);
}

/** États depuis lesquels une nouvelle version (suivi, amendement, réouverture) est permise. */
export const VERSIONABLE_STATUSES: readonly CaseStatus[] = CASE_TRANSITIONS.filter(
  (d) => d.mode === 'version',
).map((d) => d.from);

/** États où la version courante peut être modifiée (avant la revue signée). */
export const EDITABLE_STATUSES: readonly CaseStatus[] = [
  'data_entry',
  'coding',
  'triage',
  'medical_review',
];

/** État de la version courante induit par l'état du cas. */
export function versionStatusFor(caseStatus: CaseStatus): VersionStatus {
  if (caseStatus === 'data_entry' || caseStatus === 'coding' || caseStatus === 'triage')
    return 'draft';
  if (caseStatus === 'medical_review' || caseStatus === 'approval') return 'in_review';
  return 'locked';
}
