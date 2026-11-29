/**
 * Réauthentification OIDC pour la signature et pour la déclaration (M0 P3, DC-M0-ESIGN) :
 *
 * 1. {@link ReauthCoordinator.begin} prépare une demande d'autorisation `prompt=login&max_age=0`
 *    (état, nonce, PKCE) et garde la demande en attente, à usage unique, le temps du défi ;
 * 2. l'IdP renvoie le navigateur vers l'URL de retour de l'application web avec `code` et `state` ;
 * 3. {@link ReauthCoordinator.complete} reprend la demande (même utilisateur), échange le code et
 *    renvoie le **jeton d'identité brut**, qui sera présenté à `esign.sign({challengeId, idToken})`
 *    (vérification complète du jeton, du nonce et de la fraîcheur à ce moment-là).
 *
 * BioVigil ne voit jamais de mot de passe. Le vérificateur PKCE et le nonce ne quittent pas le
 * serveur ; la base ne garde que l'empreinte du nonce (`signature_challenges.nonce_hash`).
 *
 * @packageDocumentation
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { BiovigilError, type UUID } from '@biovigil/contracts';
import type {
  AuthorizationRequest,
  AuthorizationRequestInput,
  VerifiedIdentity,
} from '@biovigil/identity/oidc';

/** Objet d'une réauthentification. */
export type ReauthPurpose = 'signature' | 'declaration';

/** Fournisseur OIDC utilisé (`OidcIdentityProvider` de `@biovigil/identity/oidc`). */
export interface ReauthIdentityProvider {
  readonly issuer: string;
  createAuthorizationRequest(input: AuthorizationRequestInput): Promise<AuthorizationRequest>;
  /** Vérifie signature, émetteur, audience, expiration et nonce du jeton d'identité. */
  verifyIdToken(idToken: string, expectedNonce: string): Promise<VerifiedIdentity>;
}

/** Échange d'un code d'autorisation contre le jeton d'identité brut. */
export interface IdTokenCodeExchanger {
  exchange(input: { code: string; codeVerifier: string; redirectUri: string }): Promise<string>;
}

/** Demande de réauthentification en attente. */
export interface PendingReauth {
  state: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
  userId: UUID;
  purpose: ReauthPurpose;
  challengeId?: UUID;
  /** Instant d'expiration (ms epoch). */
  expiresAt: number;
}

/** Stockage des demandes en attente (usage unique). */
export interface ReauthPendingStore {
  save(pending: PendingReauth): Promise<void>;
  /** Retire et renvoie la demande (une seule fois). */
  take(state: string): Promise<PendingReauth | undefined>;
}

/** Empreinte SHA-256 hexadécimale. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Égalité en temps constant de deux empreintes hexadécimales. */
export function sameDigest(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Demandes en mémoire (un seul processus ; tests et développement). */
export class InMemoryReauthPendingStore implements ReauthPendingStore {
  private readonly items = new Map<string, PendingReauth>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  async save(pending: PendingReauth): Promise<void> {
    const t = this.now().getTime();
    for (const [k, v] of this.items) if (v.expiresAt < t) this.items.delete(k);
    this.items.set(sha256Hex(pending.state), { ...pending });
  }

  async take(state: string): Promise<PendingReauth | undefined> {
    const k = sha256Hex(state);
    const p = this.items.get(k);
    this.items.delete(k);
    return p;
  }
}

/** Sous-ensemble d'un client Redis (`ioredis`) utilisé. */
export interface RedisLikeClient {
  set(key: string, value: string, mode: 'PX', ttlMs: number): Promise<unknown>;
  getdel(key: string): Promise<string | null>;
}

/**
 * Demandes dans Redis (plusieurs instances de l'API) : clé = empreinte de l'état, expiration au
 * terme du défi, lecture-suppression atomique (`GETDEL`). Le nonce et le vérificateur PKCE y sont
 * conservés le temps du défi seulement (aucune PII).
 */
export class RedisReauthPendingStore implements ReauthPendingStore {
  constructor(
    private readonly redis: RedisLikeClient,
    private readonly options: { prefix?: string; now?: () => Date } = {},
  ) {}

  private key(state: string): string {
    return `${this.options.prefix ?? 'biovigil:esign:reauth:'}${sha256Hex(state)}`;
  }

  async save(pending: PendingReauth): Promise<void> {
    const now = (this.options.now ?? (() => new Date()))().getTime();
    const ttl = Math.max(1_000, pending.expiresAt - now);
    await this.redis.set(this.key(pending.state), JSON.stringify(pending), 'PX', ttl);
  }

  async take(state: string): Promise<PendingReauth | undefined> {
    const raw = await this.redis.getdel(this.key(state));
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as PendingReauth;
    } catch {
      return undefined;
    }
  }
}

/** Options de l'échange de code. */
export interface OidcCodeExchangerOptions {
  issuer: string;
  clientId: string;
  /** Secret du client confidentiel, lu par `@biovigil/config` (jamais dans le code). */
  clientSecret?: string;
  fetch?: typeof fetch;
}

/** Refuse un point de terminaison non HTTPS, sauf en boucle locale (développement). */
function assertSecure(raw: string): string {
  const url = new URL(raw);
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new BiovigilError('REAUTH_FAILED', 'esign.errors.idp_unavailable');
  }
  return url.toString();
}

/**
 * Échange de code au point de terminaison `token` de l'IdP (découverte OIDC), avec le
 * vérificateur PKCE. Renvoie le jeton d'identité brut, **non vérifié** : la vérification complète
 * a lieu dans `esign.sign`.
 */
export class OidcCodeExchanger implements IdTokenCodeExchanger {
  private tokenEndpoint?: Promise<string>;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: OidcCodeExchangerOptions) {
    this.fetchImpl = options.fetch ?? fetch;
    assertSecure(options.issuer);
  }

  private endpoint(): Promise<string> {
    this.tokenEndpoint ??= (async () => {
      const res = await this.fetchImpl(
        `${this.options.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`,
        { headers: { accept: 'application/json' } },
      );
      if (!res.ok) throw new Error('discovery');
      const d = (await res.json()) as { issuer?: unknown; token_endpoint?: unknown };
      if (d.issuer !== this.options.issuer || typeof d.token_endpoint !== 'string') {
        throw new Error('discovery');
      }
      return assertSecure(d.token_endpoint);
    })();
    return this.tokenEndpoint.catch((e: unknown) => {
      this.tokenEndpoint = undefined;
      throw e;
    });
  }

  async exchange(input: { code: string; codeVerifier: string; redirectUri: string }) {
    let endpoint: string;
    try {
      endpoint = await this.endpoint();
    } catch {
      throw new BiovigilError('REAUTH_FAILED', 'esign.errors.idp_unavailable');
    }
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: this.options.clientId,
      code_verifier: input.codeVerifier,
      ...(this.options.clientSecret ? { client_secret: this.options.clientSecret } : {}),
    });
    const res = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    }).catch(() => undefined);
    if (!res?.ok) throw new BiovigilError('REAUTH_FAILED', 'esign.errors.code_exchange_failed');
    const tokens = (await res.json().catch(() => ({}))) as { id_token?: unknown };
    if (typeof tokens.id_token !== 'string') {
      throw new BiovigilError('REAUTH_FAILED', 'esign.errors.code_exchange_failed');
    }
    return tokens.id_token;
  }
}

/** Dépendances du coordinateur. */
export interface ReauthCoordinatorDeps {
  provider: ReauthIdentityProvider;
  exchanger: IdTokenCodeExchanger;
  pending: ReauthPendingStore;
  /** URL de retour enregistrée auprès de l'IdP (page de retour de l'application web). */
  redirectUri: string;
  now?: () => Date;
}

/** Réauthentification commencée. */
export interface ReauthStart {
  url: string;
  nonceHash: string;
  expiresAt: Date;
}

/** Réauthentification terminée : jeton brut à présenter. */
export interface ReauthCompletion {
  purpose: ReauthPurpose;
  challengeId?: UUID;
  idToken: string;
  /** Nonce de la demande (sert à la vérification de la déclaration ; jamais renvoyé au client). */
  nonce: string;
}

/** Coordinateur des réauthentifications. */
export class ReauthCoordinator {
  private readonly now: () => Date;

  constructor(private readonly deps: ReauthCoordinatorDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  get issuer(): string {
    return this.deps.provider.issuer;
  }

  /** Vérifie un jeton d'identité (signature JWKS, émetteur, audience, expiration, nonce). */
  verifyIdToken(idToken: string, nonce: string): Promise<VerifiedIdentity> {
    return this.deps.provider.verifyIdToken(idToken, nonce);
  }

  /** Prépare la redirection vers l'IdP (`prompt=login`, `max_age=0`). */
  async begin(input: {
    userId: UUID;
    purpose: ReauthPurpose;
    challengeId?: UUID;
    expiresAt: Date;
    loginHint?: string;
  }): Promise<ReauthStart> {
    const request = await this.deps.provider.createAuthorizationRequest({
      redirectUri: this.deps.redirectUri,
      purpose: 'reauth',
      forceLogin: true,
      ...(input.loginHint ? { loginHint: input.loginHint } : {}),
    });
    await this.deps.pending.save({
      state: request.state,
      nonce: request.nonce,
      codeVerifier: request.codeVerifier,
      redirectUri: request.redirectUri,
      userId: input.userId,
      purpose: input.purpose,
      ...(input.challengeId ? { challengeId: input.challengeId } : {}),
      expiresAt: input.expiresAt.getTime(),
    });
    return { url: request.url, nonceHash: sha256Hex(request.nonce), expiresAt: input.expiresAt };
  }

  /** Reprend la demande (usage unique, même utilisateur) et échange le code. */
  async complete(input: { userId: UUID; state: string; code: string }): Promise<ReauthCompletion> {
    const pending = await this.deps.pending.take(input.state);
    if (!pending || pending.expiresAt < this.now().getTime()) {
      throw new BiovigilError('REAUTH_REQUIRED', 'esign.errors.reauth_expired');
    }
    if (pending.userId !== input.userId) {
      throw new BiovigilError('FORBIDDEN', 'esign.errors.reauth_owner');
    }
    const idToken = await this.deps.exchanger.exchange({
      code: input.code,
      codeVerifier: pending.codeVerifier,
      redirectUri: pending.redirectUri,
    });
    return {
      purpose: pending.purpose,
      ...(pending.challengeId ? { challengeId: pending.challengeId } : {}),
      idToken,
      nonce: pending.nonce,
    };
  }
}
