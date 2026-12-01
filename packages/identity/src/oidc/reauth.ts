/**
 * Preuve de réauthentification pour la signature électronique (M0 P3, QO-51 / Q-03 ; utilisée par
 * M0-25) : jeton frais obtenu par `prompt=login`, **MFA présente** et `auth_time` d'au plus
 * 120 secondes (paramètre `esign.max_auth_age_seconds`), même utilisateur que la session.
 * Valeur prudente : sans `auth_time` explicite ou sans MFA, la signature est refusée.
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';
import type { VerifiedIdentity } from './types.js';

/** Âge maximal par défaut de l'authentification pour signer (secondes). */
export const DEFAULT_MAX_AUTH_AGE_SECONDS = 120;

/** Attentes de la vérification. */
export interface FreshMfaExpectation {
  /** Identifiant IdP de l'utilisateur de la session. */
  subject: string;
  issuer: string;
  maxAgeSeconds?: number;
  now?: Date;
}

/** Motifs de refus (codes, sans PII). */
export type ReauthFailure =
  | 'subject_mismatch'
  | 'auth_time_missing'
  | 'auth_too_old'
  | 'mfa_missing';

/** Motif de refus, ou `undefined` si la preuve est acceptable. */
export function freshMfaFailure(
  identity: VerifiedIdentity,
  expected: FreshMfaExpectation,
): ReauthFailure | undefined {
  if (identity.issuer !== expected.issuer || identity.subject !== expected.subject) {
    return 'subject_mismatch';
  }
  if (!identity.authTimeClaimed) return 'auth_time_missing';
  const now = (expected.now ?? new Date()).getTime();
  const age = (now - identity.authTime.getTime()) / 1000;
  const max = expected.maxAgeSeconds ?? DEFAULT_MAX_AUTH_AGE_SECONDS;
  // Un auth_time dans le futur (au-delà de 60 s de tolérance) est aussi refusé.
  if (age > max || age < -60) return 'auth_too_old';
  if (!identity.mfa) return 'mfa_missing';
  return undefined;
}

/** Lève `REAUTH_FAILED` si la réauthentification ne prouve pas une MFA fraîche du même utilisateur. */
export function assertFreshMfa(identity: VerifiedIdentity, expected: FreshMfaExpectation): void {
  const failure = freshMfaFailure(identity, expected);
  if (failure)
    throw new BiovigilError('REAUTH_FAILED', 'errors.esign.reauth_failed', { reason: failure });
}
