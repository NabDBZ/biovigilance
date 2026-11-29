/**
 * Authentification des comptes de service (lot M0-15) : jeton d'accès OIDC obtenu par le flux
 * `client_credentials` (`Authorization: Bearer <JWT>`), vérifié par JWKS (signature, `iss`, `aud`
 * = l'API BioVigil, `exp`), identifiant du client lu dans `azp`, `appid` (Entra ID v1) ou
 * `client_id`. Un jeton délégué d'utilisateur (`scp`, `idtyp=user`) est refusé : un compte de
 * service n'agit jamais avec l'identité d'une personne. L'en-tête `X-BioVigil-On-Behalf-Of`
 * désigne l'utilisateur humain pour le compte duquel il agit (`Actor.onBehalfOf`, audité).
 *
 * Les échecs sont journalisés dans `auth_events` (codes seulement, empreinte du client inconnu).
 *
 * @packageDocumentation
 */
import type { IncomingMessage } from 'node:http';
import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { isBiovigilError, type Actor } from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { recordAuthEvent, subjectHash } from '../oidc/auth-events.js';
import type { ServiceAccountService } from './service.js';

/** En-tête « pour le compte de ». */
export const ON_BEHALF_OF_HEADER = 'x-biovigil-on-behalf-of';

/** Options de la vérification. */
export interface ServiceTokenVerifierOptions {
  issuer: string;
  /** Audience attendue (identifiant de l'API BioVigil chez l'IdP). */
  audience: string;
  /** JWKS de l'émetteur (défaut : `<issuer>/.well-known/openid-configuration` → `jwks_uri`). */
  jwks?: JWTVerifyGetKey;
  jwksUri?: string;
  algorithms?: readonly string[];
  clockToleranceSeconds?: number;
  now?: () => Date;
  fetch?: typeof fetch;
}

/** Motifs de refus. */
export type ServiceTokenFailure =
  | 'token_invalid'
  | 'client_missing'
  | 'delegated_token'
  | 'unknown_client'
  | 'on_behalf_of_invalid';

/** Vérification d'un jeton d'accès de compte de service. */
export class ServiceTokenVerifier {
  private jwks?: Promise<JWTVerifyGetKey>;

  constructor(private readonly options: ServiceTokenVerifierOptions) {}

  private keys(): Promise<JWTVerifyGetKey> {
    if (this.options.jwks) return Promise.resolve(this.options.jwks);
    this.jwks ??= (async () => {
      if (this.options.jwksUri) return createRemoteJWKSet(new URL(this.options.jwksUri));
      const f = this.options.fetch ?? fetch;
      const res = await f(
        `${this.options.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`,
      );
      const d = (await res.json()) as { jwks_uri?: unknown; issuer?: unknown };
      if (d.issuer !== this.options.issuer || typeof d.jwks_uri !== 'string') {
        throw new Error('discovery');
      }
      return createRemoteJWKSet(new URL(d.jwks_uri));
    })();
    return this.jwks.catch((e: unknown) => {
      this.jwks = undefined;
      throw e;
    });
  }

  /** Identifiant du client d'un jeton valide, ou motif de refus. */
  async verify(
    token: string,
  ): Promise<{ ok: true; clientId: string } | { ok: false; reason: ServiceTokenFailure }> {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, await this.keys(), {
        issuer: this.options.issuer,
        audience: this.options.audience,
        algorithms: [...(this.options.algorithms ?? ['RS256', 'ES256', 'PS256'])],
        clockTolerance: this.options.clockToleranceSeconds ?? 60,
        currentDate: (this.options.now ?? (() => new Date()))(),
        requiredClaims: ['exp', 'iat'],
      }));
    } catch {
      return { ok: false, reason: 'token_invalid' };
    }
    if (payload.scp !== undefined || payload.idtyp === 'user') {
      return { ok: false, reason: 'delegated_token' };
    }
    const clientId = [payload.azp, payload.appid, payload.client_id].find(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
    if (!clientId) return { ok: false, reason: 'client_missing' };
    return { ok: true, clientId };
  }
}

/** Résultat de l'authentification (même forme que l'`Authenticator` de l'API). */
export interface ServiceAuthenticationResult {
  actor?: Actor;
}

/** Authentificateur des comptes de service. */
export class ServiceAccountAuthenticator {
  constructor(
    private readonly deps: {
      verifier: ServiceTokenVerifier;
      accounts: ServiceAccountService;
      db: PrismaClient;
      issuer: string;
      subjectHashKey?: string;
      now?: () => Date;
    },
  ) {}

  private async fail(reason: ServiceTokenFailure, req: IncomingMessage, clientId?: string) {
    await recordAuthEvent(this.deps.db, {
      type: 'login_failure',
      at: (this.deps.now ?? (() => new Date()))(),
      ...(clientId
        ? { subjectHash: subjectHash(this.deps.issuer, clientId, this.deps.subjectHashKey) }
        : {}),
      ...(req.socket?.remoteAddress ? { ip: req.socket.remoteAddress } : {}),
      detail: { reason, accountKind: 'service' },
    });
    return {};
  }

  /** Authentifie une requête portant un jeton `Bearer` JWT ; sinon, requête anonyme. */
  async authenticate(req: IncomingMessage): Promise<ServiceAuthenticationResult> {
    const header = req.headers.authorization;
    const m = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
      (Array.isArray(header) ? header[0] : header) ?? '',
    );
    if (!m?.[1]) return {};
    const verified = await this.deps.verifier.verify(m[1]);
    if (!verified.ok) return this.fail(verified.reason, req);
    const raw = req.headers[ON_BEHALF_OF_HEADER];
    const onBehalfOf = Array.isArray(raw) ? raw[0] : raw;
    let actor: Actor | undefined;
    try {
      actor = await this.deps.accounts.resolveActor({
        issuer: this.deps.issuer,
        clientId: verified.clientId,
        ...(onBehalfOf !== undefined ? { onBehalfOf } : {}),
      });
    } catch (e) {
      if (isBiovigilError(e)) return this.fail('on_behalf_of_invalid', req, verified.clientId);
      throw e;
    }
    if (!actor) return this.fail('unknown_client', req, verified.clientId);
    return { actor };
  }
}
