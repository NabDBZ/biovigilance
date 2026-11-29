/**
 * Motifs d'erreur métier de M4 (M4 §7, « Codes d'erreur métier ») et code normalisé du socle
 * (`BIOVIGIL_ERROR_CODES`). Le motif est transmis dans `details.reason`.
 *
 * Écart : le socle n'a pas de code 422 ; les motifs « 422 » de la spec sont rendus en
 * `VALIDATION` (400), les motifs « 409 » en `INVALID_STATE` (409). Demande de contrat
 * `2026-11-29-m4-codes-422.md`.
 *
 * @packageDocumentation
 */
import type { BiovigilErrorCode } from '../errors.js';

/** Motif métier de M4 → code normalisé. */
export const M4_ERROR_REASONS = {
  M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY: 'INVALID_STATE',
  M4_TYPE1_NON_RESPONDERS: 'INVALID_STATE',
  M4_MONTHLY_UNRECONCILED_VARIANCE: 'INVALID_STATE',
  M4_DESTRUCTION_NOT_AUTHORIZED: 'INVALID_STATE',
  M4_WITNESS_NOT_QUALIFIED: 'VALIDATION',
  M4_KNOWLEDGE_AFTER_CREATION: 'VALIDATION',
  M4_RETURN_MISSING_WRITTEN_ORDER: 'VALIDATION',
  M4_EXPLAINED_LOSS_OVER_THRESHOLD: 'VALIDATION',
  /** Transition non permise par la machine à états (§3.2). */
  M4_INVALID_TRANSITION: 'INVALID_STATE',
  /** Champ obligatoire de l'étape manquant (justification, pièce jointe, cause…). */
  M4_MISSING_FIELD: 'VALIDATION',
  /** Signature dont la signification ou l'instantané ne correspond pas. */
  M4_SIGNATURE_MISMATCH: 'HASH_MISMATCH',
  /** Enregistrement inconnu. */
  M4_NOT_FOUND: 'NOT_FOUND',
  /** Saisie antérieure à la création sans motif (audit, §12). */
  M4_BACKDATED_REASON_REQUIRED: 'REASON_REQUIRED',
  /** Pénurie issue d'une décision de cesser la vente : régime de la cessation (REQ-M4-026). */
  M4_SHORTAGE_IS_DISCONTINUATION: 'VALIDATION',
  /** Rapport final RSD sans inventaire physique à la date de fin de licence (REQ-M4-053). */
  M4_FINAL_REPORT_COUNT_REQUIRED: 'VALIDATION',
} as const satisfies Record<string, BiovigilErrorCode>;

/** Motif métier de M4. */
export type M4ErrorReason = keyof typeof M4_ERROR_REASONS;

/** Clé i18n d'un motif (`m4.errors.<motif en minuscules>`). */
export function m4ErrorI18nKey(reason: M4ErrorReason): string {
  return `m4.errors.${reason.toLowerCase()}`;
}
