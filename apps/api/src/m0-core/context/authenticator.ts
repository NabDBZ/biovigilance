/**
 * Authentification des requêtes. `OIDC_MODE=dev-stub` : bouchon OIDC de développement (jeton
 * `Bearer dev-stub.<base64url(JSON)>`), **refusé en production** (`assertProductionSafety` de
 * `@biovigil/config`). `OIDC_MODE=entra-id` : non implémenté avant le lot M0-11, donc toute
 * requête est anonyme (401), valeur prudente.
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
import { z } from 'zod';
import type { ApiConfig } from '../core.module/config.js';
import type { ManifestRegistry } from '../manifest-loader/manifest-registry.js';

/** Authentifie une requête à partir de son en-tête `Authorization`. */
export interface Authenticator {
  readonly mode: ApiConfig['OIDC_MODE'];
  /** Acteur authentifié, ou `undefined` (requête anonyme ou jeton refusé). */
  authenticate(authorization: string | undefined): Promise<Actor | undefined>;
}

/** Préfixe des jetons du bouchon de développement. */
export const DEV_STUB_TOKEN_PREFIX = 'dev-stub.';

/** Revendications d'un jeton du bouchon de développement (données synthétiques). */
export const devStubClaimsSchema = z
  .object({
    sub: uuidSchema,
    kind: z.enum(['user', 'service']).default('user'),
    roles: z.array(roleCodeSchema).max(11).default([]),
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

  async authenticate(authorization: string | undefined): Promise<Actor | undefined> {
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
    const permissions =
      c.kind === 'service'
        ? new Set((c.permissions ?? []).filter((p) => this.registry.hasPermission(p)))
        : this.registry.permissionsForRoles(c.roles);
    return {
      kind: c.kind,
      id: c.sub as UUID,
      ...(c.sessionId ? { sessionId: c.sessionId } : {}),
      roles: c.kind === 'service' ? [] : [...c.roles],
      permissions,
    };
  }
}

/** Mode `entra-id` avant le lot M0-11 : aucune requête n'est authentifiée. */
export class UnavailableOidcAuthenticator implements Authenticator {
  readonly mode = 'entra-id' as const;

  async authenticate(): Promise<Actor | undefined> {
    return undefined;
  }
}

/** Authentificateur selon `OIDC_MODE`. */
export function createAuthenticator(config: ApiConfig, registry: ManifestRegistry): Authenticator {
  return config.OIDC_MODE === 'dev-stub'
    ? new DevOidcStubAuthenticator(config, registry)
    : new UnavailableOidcAuthenticator();
}
