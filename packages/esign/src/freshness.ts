/**
 * Vérification d'un jeton OIDC de réauthentification (M0 P3.3 ; QO-51) : nonce du défi (comparé à
 * son empreinte), signature et revendications du jeton (`OidcIdentityProvider.verifyIdToken`),
 * puis `assertFreshMfa` : même utilisateur (`iss` + identifiant stable), MFA présente,
 * `auth_time` d'au plus 120 s. Les motifs de refus sont des codes, jamais des valeurs du jeton.
 *
 * @packageDocumentation
 */
import { decodeJwt } from 'jose';
import { isBiovigilError } from '@biovigil/contracts';
import {
  OidcError,
  assertFreshMfa,
  type ReauthFailure,
  type VerifiedIdentity,
} from '@biovigil/identity/oidc';
import type { ReauthCoordinator } from './reauth.js';
import { sameDigest, sha256Hex } from './reauth.js';

/** Motif de refus d'une réauthentification. */
export type FreshnessFailure =
  | 'token_malformed'
  | 'nonce_mismatch'
  | 'subject_mismatch'
  | 'auth_time_missing'
  | 'auth_too_old'
  | 'mfa_missing'
  | OidcError['reason'];

/** Résultat de la vérification. */
export type FreshnessResult =
  | { ok: true; identity: VerifiedIdentity }
  | { ok: false; reason: FreshnessFailure };

/** Nonce porté par un jeton (lecture non vérifiée, avant la vérification complète). */
export function claimedNonce(idToken: string): string | undefined {
  try {
    const nonce = decodeJwt(idToken).nonce;
    return typeof nonce === 'string' && nonce.length > 0 ? nonce : undefined;
  } catch {
    return undefined;
  }
}

/** Vérifie un jeton frais pour l'utilisateur attendu. */
export async function verifyFreshIdentity(
  reauth: Pick<ReauthCoordinator, 'verifyIdToken'>,
  input: {
    idToken: string;
    /** Empreinte du nonce attendu (défi) ou nonce lui-même (`nonce`). */
    nonceHash?: string;
    nonce?: string;
    user: { oidcIssuer: string; oidcSubject: string };
    maxAgeSeconds: number;
    now: Date;
  },
): Promise<FreshnessResult> {
  const nonce = claimedNonce(input.idToken);
  if (!nonce) return { ok: false, reason: 'token_malformed' };
  const expected = input.nonceHash ?? (input.nonce ? sha256Hex(input.nonce) : undefined);
  if (!expected || !sameDigest(sha256Hex(nonce), expected)) {
    return { ok: false, reason: 'nonce_mismatch' };
  }
  let identity: VerifiedIdentity;
  try {
    identity = await reauth.verifyIdToken(input.idToken, nonce);
  } catch (e) {
    return { ok: false, reason: e instanceof OidcError ? e.reason : 'id_token_invalid' };
  }
  try {
    assertFreshMfa(identity, {
      issuer: input.user.oidcIssuer,
      subject: input.user.oidcSubject,
      maxAgeSeconds: input.maxAgeSeconds,
      now: input.now,
    });
  } catch (e) {
    const reason = isBiovigilError(e) ? e.details?.reason : undefined;
    return { ok: false, reason: isReauthFailure(reason) ? reason : 'auth_too_old' };
  }
  return { ok: true, identity };
}

const REAUTH_FAILURES: readonly ReauthFailure[] = [
  'subject_mismatch',
  'auth_time_missing',
  'auth_too_old',
  'mfa_missing',
];

function isReauthFailure(v: unknown): v is ReauthFailure {
  return typeof v === 'string' && (REAUTH_FAILURES as readonly string[]).includes(v);
}
