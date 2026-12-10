/**
 * Authentification des requêtes. `OIDC_MODE=dev-stub` : bouchon OIDC de développement (jeton
 * `Bearer dev-stub.<base64url(JSON)>`), **refusé en production** (`assertProductionSafety` de
 * `@biovigil/config`). Session OIDC (cookie, lot M0-11) : `SessionAuthenticator`
 * (`m0-core/auth`). Sans authentificateur configuré, toute requête est anonyme (401).
 *
 * @packageDocumentation
 */
import { assertProductionSafety } from '@biovigil/config';
import {
  permissionCodeSchema,
  roleCodeSchema,
  uuidSchema,
  type Actor,
  type UUID,
} from '@biovigil/contracts';
import type { IncomingMessage } from 'node:http';
import { z } from 'zod';
import type { ApiConfig } from '../core.module/config.js';
import type { ManifestRegistry } from '../manifest-loader/manifest-registry.js';

/** Résultat de l'authentification d'une requête. */
export interface AuthenticationResult {
  /** Acteur authentifié ; absent pour une requête anonyme ou refusée. */
  actor?: Actor;
  /** En-têtes `Set-Cookie` à renvoyer (rotation ou fin de session). */
  setCookies?: string[];
}

/** Authentifie une requête. */
export interface Authenticator {
  authenticate(req: IncomingMessage): Promise<AuthenticationResult>;
}

/** En-tête `Authorization` d'une requête. */
export function authorizationHeader(req: IncomingMessage): string | undefined {
  const v = req.headers.authorization;
  return Array.isArray(v) ? v[0] : v;
}

/** Préfixe des jetons du bouchon de développement. */
export const DEV_STUB_TOKEN_PREFIX = 'dev-stub.';

/**
 * Rôle propre d'un compte de service (`svc_<module>_…`, M0-15) : M6 en déduit le module appelant
 * (`sourceModule`) ; il ne porte aucune permission par lui-même (les permissions techniques
 * nominatives sont dans `permissions`).
 */
export const serviceRoleCodeSchema = z.string().regex(/^svc_[a-z][a-z0-9_]{1,40}$/);

/** Revendications d'un jeton du bouchon de développement (données synthétiques). */
export const devStubClaimsSchema = z
  .object({
    sub: uuidSchema,
    kind: z.enum(['user', 'service']).default('user'),
    /**
     * Utilisateur : rôles RBAC. Compte de service : son rôle propre `svc_…` seulement (un rôle
     * RBAC y est ignoré ; un rôle `svc_…` est ignoré pour un utilisateur).
     */
    roles: z
      .array(z.union([roleCodeSchema, serviceRoleCodeSchema]))
      .max(11)
      .default([]),
    /** Permissions techniques nominatives d'un compte de service (ignorées pour un utilisateur). */
    permissions: z.array(permissionCodeSchema).max(50).optional(),
    sessionId: z.string().min(1).max(100).optional(),
  })
  .strict();

/** Revendications du bouchon. */
export type DevStubClaims = z.input<typeof devStubClaimsSchema>;

/** Fabrique un jeton du bouchon (tests et développement local seulement). */
export function devStubToken(claims: DevStubClaims): string {
  return `${DEV_STUB_TOKEN_PREFIX}${Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url')}`;
}

/** Bouchon OIDC de développement. */
export class DevOidcStubAuthenticator implements Authenticator {
  readonly mode = 'dev-stub' as const;

  constructor(
    config: ApiConfig,
    private readonly registry: ManifestRegistry,
  ) {
    // Double garde-fou : `loadApiConfig` refuse déjà cette combinaison.
    assertProductionSafety(config);
    if (config.OIDC_MODE !== 'dev-stub') throw new Error('bouchon OIDC hors du mode dev-stub');
  }

  async authenticate(req: IncomingMessage): Promise<AuthenticationResult> {
    const actor = await this.authenticateHeader(authorizationHeader(req));
    return actor ? { actor } : {};
  }

  /** Acteur d'un en-tête `Authorization` du bouchon, ou `undefined`. */
  async authenticateHeader(authorization: string | undefined): Promise<Actor | undefined> {
    const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? '');
    const token = m?.[1];
    if (!token?.startsWith(DEV_STUB_TOKEN_PREFIX)) return undefined;
    let raw: unknown;
    try {
      raw = JSON.parse(
        Buffer.from(token.slice(DEV_STUB_TOKEN_PREFIX.length), 'base64url').toString('utf8'),
      );
    } catch {
      return undefined;
    }
    const parsed = devStubClaimsSchema.safeParse(raw);
    if (!parsed.success) return undefined;
    const c = parsed.data;
    const isServiceRole = (r: string) => serviceRoleCodeSchema.safeParse(r).success;
    const roles =
      c.kind === 'service'
        ? c.roles.filter(isServiceRole)
        : c.roles.filter((r) => !isServiceRole(r));
    const permissions =
      c.kind === 'service'
        ? new Set((c.permissions ?? []).filter((p) => this.registry.hasPermission(p)))
        : this.registry.permissionsForRoles(roles);
    return {
      kind: c.kind,
      id: c.sub as UUID,
      ...(c.sessionId ? { sessionId: c.sessionId } : {}),
      roles: [...roles],
      permissions,
    };
  }
}

/** Chaîne d'authentificateurs : le premier qui identifie l'acteur l'emporte. */
export class CompositeAuthenticator implements Authenticator {
  constructor(private readonly chain: readonly Authenticator[]) {}

  async authenticate(req: IncomingMessage): Promise<AuthenticationResult> {
    const setCookies: string[] = [];
    for (const a of this.chain) {
      const r = await a.authenticate(req);
      setCookies.push(...(r.setCookies ?? []));
      if (r.actor) return { actor: r.actor, ...(setCookies.length ? { setCookies } : {}) };
    }
    return setCookies.length ? { setCookies } : {};
  }
}

/**
 * Authentificateur selon `OIDC_MODE` : la session OIDC (si fournie) d'abord, puis le jeton d'un
 * compte de service (`client_credentials`, lot M0-15, si configuré), puis le bouchon de
 * développement en mode `dev-stub`. En mode `entra-id`, le bouchon n'est jamais monté.
 */
export function createAuthenticator(
  config: ApiConfig,
  registry: ManifestRegistry,
  session?: Authenticator,
  serviceAccounts?: Authenticator,
): Authenticator {
  const chain: Authenticator[] = [];
  if (session) chain.push(session);
  if (serviceAccounts) chain.push(serviceAccounts);
  if (config.OIDC_MODE === 'dev-stub') chain.push(new DevOidcStubAuthenticator(config, registry));
  return new CompositeAuthenticator(chain);
}
