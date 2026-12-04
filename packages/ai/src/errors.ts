/**
 * Erreurs de `@biovigil/ai` : {@link BiovigilError} avec une clé i18n `m2.errors.ai_<motif>` et des
 * détails **sans PII ni texte de source** (identifiants, chemins, codes).
 *
 * @packageDocumentation
 */
import { BiovigilError, type BiovigilErrorCode, type JsonValue } from '@biovigil/contracts';

/** Motifs d'erreur de l'IA. */
export const AI_ERROR_REASONS = {
  /** Indicateur `m2.ai.asr_drafting.enabled` désactivé ou fournisseur `disabled`. */
  disabled: 'INVALID_STATE',
  /** Fournisseur non configuré (modèle, région, client, plafond nul) ; QO-IA-01. */
  not_configured: 'INVALID_STATE',
  /** Type d'entrée hors de la liste blanche (IA-01 §5.1). */
  input_type_not_allowed: 'VALIDATION',
  /** Paquet d'entrée mal formé. */
  invalid_package: 'VALIDATION',
  /** PII détectée dans le paquet : refus avant tout appel (QO-IA-03). */
  pii_detected: 'TRANSFER_NOT_AUTHORIZED',
  /** Organisation du fournisseur absente : TransferGuard ne peut pas statuer. */
  provider_organization_missing: 'TRANSFER_NOT_AUTHORIZED',
  /** Communication refusée par TransferGuard. */
  transfer_not_authorized: 'TRANSFER_NOT_AUTHORIZED',
  /** Demande au-delà du plafond de jetons. */
  token_cap_exceeded: 'VALIDATION',
  /** Sortie du modèle non conforme au schéma. */
  invalid_output: 'VALIDATION',
  /** Échec du fournisseur (réseau, quota…). */
  provider_failure: 'INVALID_STATE',
} as const satisfies Record<string, BiovigilErrorCode>;

/** Motif d'erreur de l'IA. */
export type AiErrorReason = keyof typeof AI_ERROR_REASONS;

/** Erreur de l'IA (code normalisé, clé i18n, détails sans PII). */
export function aiError(reason: AiErrorReason, details?: Record<string, JsonValue>): BiovigilError {
  return new BiovigilError(AI_ERROR_REASONS[reason], `m2.errors.ai_${reason}`, {
    reason,
    ...(details ?? {}),
  });
}

/** Motif d'une erreur de l'IA, ou `undefined`. */
export function aiErrorReason(error: unknown): AiErrorReason | undefined {
  if (!(error instanceof BiovigilError)) return undefined;
  const r = error.details?.['reason'];
  return typeof r === 'string' && r in AI_ERROR_REASONS ? (r as AiErrorReason) : undefined;
}
