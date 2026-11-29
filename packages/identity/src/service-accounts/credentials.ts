/**
 * Identifiants clients OIDC d'un compte de service et rotation des secrets (lot M0-15 ;
 * `CLAUDE.md` §2 : aucun secret dans le code, variables via `@biovigil/config`).
 *
 * Variables (préfixe `SVC_<NOM>_`, injectées depuis le coffre de clés) :
 * - `CLIENT_ID`, `TOKEN_ENDPOINT` (HTTPS), `SCOPE` (ex. `api://biovigil/.default`) ;
 * - `CLIENT_SECRET` : secret courant ; `CLIENT_SECRET_NEXT` : secret suivant pendant la rotation.
 *
 * Rotation sans interruption : le coffre publie d'abord `…_NEXT` (enregistré chez l'IdP), la source
 * l'essaie si le courant est refusé (`invalid_client`) et le retient ; puis `…_NEXT` devient le
 * courant et l'ancien est révoqué chez l'IdP. Les variables sont relues à chaque demande de jeton
 * (`reload`), sans redémarrage. Aucune valeur de secret n'apparaît dans une erreur ou un journal.
 *
 * @packageDocumentation
 */
import { ConfigError, loadConfig } from '@biovigil/config';
import { z } from 'zod';

/** Identifiants d'un compte de service. */
export interface ServiceAccountCredentials {
  clientId: string;
  tokenEndpoint: string;
  scope: string;
  /** Secrets acceptables, du courant au suivant. */
  secrets: string[];
}

/** Nom de compte en variable d'environnement (`m6_gateway` → `SVC_M6_GATEWAY_`). */
export function credentialsEnvPrefix(name: string): string {
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(name)) throw new Error('nom de compte de service invalide');
  return `SVC_${name.toUpperCase()}_`;
}

const httpsUrl = z
  .string()
  .url()
  .refine((u) => {
    const url = new URL(u);
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost'))
    );
  }, 'HTTPS exigé');

/**
 * Lit les identifiants avec `@biovigil/config` (`loadConfig` : `ConfigError` ne nomme que les
 * variables fautives, jamais leurs valeurs).
 */
export function serviceAccountCredentialsFromEnv(
  name: string,
  env: Record<string, string | undefined> = process.env,
): ServiceAccountCredentials {
  const p = credentialsEnvPrefix(name);
  const schema = z.object({
    [`${p}CLIENT_ID`]: z.string().min(3).max(200),
    [`${p}TOKEN_ENDPOINT`]: httpsUrl,
    [`${p}SCOPE`]: z.string().min(1).max(500),
    [`${p}CLIENT_SECRET`]: z.string().min(16),
    [`${p}CLIENT_SECRET_NEXT`]: z.string().min(16).optional(),
  });
  // Seules les variables du compte sont validées (les autres variables d'environnement sont ignorées).
  const picked = Object.fromEntries(Object.entries(env).filter(([k]) => k.startsWith(p)));
  const c = loadConfig(schema, picked) as Record<string, string | undefined>;
  return {
    clientId: c[`${p}CLIENT_ID`] as string,
    tokenEndpoint: c[`${p}TOKEN_ENDPOINT`] as string,
    scope: c[`${p}SCOPE`] as string,
    secrets: [c[`${p}CLIENT_SECRET`], c[`${p}CLIENT_SECRET_NEXT`]].filter(
      (s): s is string => typeof s === 'string',
    ),
  };
}

/** Erreur d'obtention d'un jeton (code seulement). */
export class ServiceTokenError extends Error {
  constructor(public readonly reason: 'invalid_client' | 'token_endpoint_failed' | 'bad_response') {
    super(`service-token:${reason}`);
    this.name = 'ServiceTokenError';
  }
}

/** Options de la source de jetons. */
export interface ClientCredentialsTokenSourceOptions {
  /** Relit les identifiants (défaut : `serviceAccountCredentialsFromEnv(name)`). */
  reload: () => ServiceAccountCredentials;
  /** Marge de renouvellement avant l'expiration (défaut 60 s). */
  refreshMarginSeconds?: number;
  now?: () => Date;
  fetch?: typeof fetch;
}

/** Jetons d'accès `client_credentials`, en cache jusqu'à l'expiration, avec rotation du secret. */
export class ClientCredentialsTokenSource {
  private cached?: { token: string; expiresAt: number };
  private preferred = 0;
  private readonly now: () => Date;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: ClientCredentialsTokenSourceOptions) {
    this.now = options.now ?? (() => new Date());
    this.fetchImpl = options.fetch ?? fetch;
  }

  /** Source pour un compte nommé, identifiants lus par `@biovigil/config`. */
  static fromEnv(
    name: string,
    options: Omit<ClientCredentialsTokenSourceOptions, 'reload'> & {
      env?: () => Record<string, string | undefined>;
    } = {},
  ): ClientCredentialsTokenSource {
    return new ClientCredentialsTokenSource({
      ...options,
      reload: () => serviceAccountCredentialsFromEnv(name, options.env?.() ?? process.env),
    });
  }

  /** Index du secret actuellement retenu (0 = courant, 1 = suivant) ; pour les tests. */
  get secretIndex(): number {
    return this.preferred;
  }

  /** Vide le cache (ex. après une révocation). */
  invalidate(): void {
    this.cached = undefined;
  }

  private async request(c: ServiceAccountCredentials, secret: string) {
    const res = await this.fetchImpl(c.tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: c.clientId,
        client_secret: secret,
        scope: c.scope,
      }),
    }).catch(() => {
      throw new ServiceTokenError('token_endpoint_failed');
    });
    if (res.status === 400 || res.status === 401) {
      const body = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (body.error === 'invalid_client' || res.status === 401) return 'invalid_client' as const;
      throw new ServiceTokenError('token_endpoint_failed');
    }
    if (!res.ok) throw new ServiceTokenError('token_endpoint_failed');
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (typeof body.access_token !== 'string' || typeof body.expires_in !== 'number') {
      throw new ServiceTokenError('bad_response');
    }
    return { token: body.access_token, expiresIn: body.expires_in };
  }

  /** Jeton d'accès valide (renouvelé avant l'expiration). */
  async token(): Promise<string> {
    const now = this.now().getTime();
    const margin = (this.options.refreshMarginSeconds ?? 60) * 1000;
    if (this.cached && this.cached.expiresAt - margin > now) return this.cached.token;
    let creds: ServiceAccountCredentials;
    try {
      creds = this.options.reload();
    } catch (e) {
      // `ConfigError` ne nomme que les variables : on la propage telle quelle.
      if (e instanceof ConfigError) throw e;
      throw new ServiceTokenError('bad_response');
    }
    if (this.preferred >= creds.secrets.length) this.preferred = 0;
    const order = [
      this.preferred,
      ...creds.secrets.map((_, i) => i).filter((i) => i !== this.preferred),
    ];
    for (const i of order) {
      const secret = creds.secrets[i];
      if (secret === undefined) continue;
      const r = await this.request(creds, secret);
      if (r === 'invalid_client') continue;
      this.preferred = i;
      this.cached = { token: r.token, expiresAt: now + r.expiresIn * 1000 };
      return r.token;
    }
    throw new ServiceTokenError('invalid_client');
  }
}
