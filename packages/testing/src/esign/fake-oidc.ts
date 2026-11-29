/**
 * Faux fournisseur OIDC pour les tests de signature : émet des jetons compacts non signés dont
 * l'`auth_time` est contrôlable. Aucun secret, aucun compte réel.
 *
 * @packageDocumentation
 */
import type { Clock, UUID } from '@biovigil/contracts';

/** Revendications d'un faux jeton d'identité. */
export interface FakeIdTokenClaims {
  iss: string;
  aud: string;
  sub: string;
  /** Identifiant d'objet stable (Entra ID) ; identique à `sub` dans l'IdP de test. */
  oid?: string;
  nonce: string;
  /** Secondes depuis l'époque. */
  auth_time: number;
  iat: number;
  exp: number;
  amr: string[];
  name: string;
}

/** Émetteur fictif. */
export const FAKE_OIDC_ISSUER = 'https://login.example.test/biovigil-test/v2.0';
/** Audience fictive. */
export const FAKE_OIDC_AUDIENCE = 'biovigil-test';

function b64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

/** Paramètres d'émission. */
export interface IssueIdTokenInput {
  sub: UUID | string;
  nonce: string;
  /** Instant de l'authentification ; défaut : maintenant. */
  authTime?: Date;
  /** Âge de l'authentification en secondes (prioritaire sur `authTime`). */
  authAgeSeconds?: number;
  /** Défaut `['pwd', 'mfa']` ; omettre `mfa` pour simuler une réauthentification sans MFA. */
  amr?: string[];
  /** Nom imprimé synthétique. */
  name?: string;
  /** Remplace l'émetteur (test de refus). */
  iss?: string;
}

/** Faux fournisseur OIDC. */
export class FakeOidcProvider {
  constructor(private readonly clock: Clock) {}

  /** Émet un jeton compact `en-tête.charge.signature-factice`. */
  issueIdToken(input: IssueIdTokenInput): string {
    const nowS = Math.floor(this.clock.now().getTime() / 1000);
    const authS =
      input.authAgeSeconds !== undefined
        ? nowS - input.authAgeSeconds
        : Math.floor((input.authTime ?? this.clock.now()).getTime() / 1000);
    const claims: FakeIdTokenClaims = {
      iss: input.iss ?? FAKE_OIDC_ISSUER,
      aud: FAKE_OIDC_AUDIENCE,
      sub: input.sub,
      oid: input.sub,
      nonce: input.nonce,
      auth_time: authS,
      iat: nowS,
      exp: nowS + 300,
      amr: input.amr ?? ['pwd', 'mfa'],
      name: input.name ?? 'Utilisateur Synthétique',
    };
    return `${b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${b64url(
      JSON.stringify(claims),
    )}.${b64url('simulacre')}`;
  }
}

/** Décode un faux jeton ; `undefined` s'il est illisible. */
export function decodeFakeIdToken(token: string): FakeIdTokenClaims | undefined {
  const part = token.split('.')[1];
  if (!part) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as unknown;
    if (typeof claims !== 'object' || claims === null) return undefined;
    return claims as FakeIdTokenClaims;
  } catch {
    return undefined;
  }
}

/**
 * Simule le retour de l'IdP pour un défi : extrait le `nonce` de l'URL de réauthentification et
 * émet un jeton pour `sub`.
 */
export function idTokenForChallenge(
  oidc: FakeOidcProvider,
  reauthUrl: string,
  input: Omit<IssueIdTokenInput, 'nonce'> & { nonce?: string },
): string {
  return oidc.issueIdToken({ ...input, nonce: input.nonce ?? nonceFromReauthUrl(reauthUrl) });
}

/** Extrait le `nonce` d'une URL de réauthentification (pour les tests). */
export function nonceFromReauthUrl(url: string): string {
  return new URL(url).searchParams.get('nonce') ?? '';
}
