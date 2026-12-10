/**
 * Comptes de service synthétiques du démarrage local (`pnpm dev:all`) : lus en base après le jeu
 * `seed/synthetic-cross` (rôle `svc_<module>_…` → permissions techniques nominatives), ils
 * reçoivent un **jeton de développement** du bouchon OIDC (`OIDC_MODE=dev-stub`, refusé en
 * production) gardé dans `tools/dev/.data/secrets.json` (non versionné), puis les variables
 * d'environnement des modules qui les utilisent. Un compte de service ne signe jamais.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';

/** Compte de service lu en base. */
export interface DevServiceAccount {
  id: string;
  role: string;
  permissions: string[];
}

/** Préfixe des jetons du bouchon de développement de l'API (`DEV_STUB_TOKEN_PREFIX`). */
const DEV_STUB_PREFIX = 'dev-stub.';

/** Jeton du bouchon de développement pour un compte de service (jamais accepté en production). */
export function devServiceToken(account: DevServiceAccount): string {
  // Le rôle propre `svc_<module>_…` accompagne le jeton : M6 en déduit le module appelant
  // (`sourceModule` des soumissions, INT-02) ; sans lui, M6 refuse la demande (403).
  const claims = {
    sub: account.id,
    kind: 'service',
    roles: [account.role],
    permissions: account.permissions.slice(0, 50),
  };
  return `${DEV_STUB_PREFIX}${Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url')}`;
}

/** Comptes de service actifs portant un rôle `svc_*`, avec les permissions du rôle. */
export async function loadServiceAccounts(prisma: PrismaClient): Promise<DevServiceAccount[]> {
  const users = await prisma.user.findMany({
    where: { isServiceAccount: true, status: 'active' },
    include: { roleAssignments: { where: { revokedAt: null } } },
    orderBy: { id: 'asc' },
  });
  const roleCodes = [...new Set(users.flatMap((u) => u.roleAssignments.map((a) => a.roleCode)))];
  const roles = await prisma.role.findMany({ where: { code: { in: roleCodes } } });
  const perms = new Map(roles.map((r) => [r.code, r.permissions]));
  const out: DevServiceAccount[] = [];
  for (const u of users) {
    const role = u.roleAssignments.map((a) => a.roleCode).find((c) => c.startsWith('svc_'));
    if (!role) continue;
    out.push({ id: u.id, role, permissions: [...(perms.get(role) ?? [])].sort() });
  }
  return out;
}

/** Variables d'environnement des modules, par rôle de compte de service. */
export const SERVICE_ACCOUNT_ENV: Readonly<
  Record<string, { id?: string[]; token?: string[]; apiUrl?: string[] }>
> = {
  svc_m1_icsr: { id: ['M1_SERVICE_ACCOUNT_ID'] },
  svc_m2_safety: {
    id: ['M2_SERVICE_ACCOUNT_ID'],
    // `M2_M1_BASE_URL` : API agrégée de M1 (`GET /m1/aggregate/cases`, DC-M2-03) servie par la
    // même API ; sans elle, la compilation des RSA est refusée au montage de M2.
    token: ['M2_WORKER_SERVICE_TOKEN', 'M2_SERVICE_TOKEN'],
    apiUrl: ['M2_INTERNAL_API_URL', 'M2_M1_BASE_URL'],
  },
  svc_m3_literature: { id: ['M3_SERVICE_ACCOUNT_ID'] },
  svc_m4_supply: {
    token: ['M4_SERVICE_TOKEN', 'M4_WORKER_TOKEN'],
    apiUrl: ['M4_M6_BASE_URL', 'M4_API_BASE_URL'],
  },
  // M6 : tâches de fond du travailleur (`POST /m6/jobs/:job/run`).
  svc_m6_submissions: { token: ['M6_WORKER_SERVICE_TOKEN'], apiUrl: ['M6_INTERNAL_API_URL'] },
  svc_m7_quality: { id: ['M7_SERVICE_ACCOUNT_ID'] },
  // M8 : le travailleur lit les agrégats des modules par l'API (compte `svc_m8_stats`).
  svc_m8_stats: { token: ['M8_WORKER_SERVICE_TOKEN'], apiUrl: ['M8_INTERNAL_API_URL'] },
};

/** Jetons et variables des comptes de service ; l'environnement existant l'emporte. */
export function serviceAccountEnv(
  accounts: readonly DevServiceAccount[],
  apiUrl: string,
  base: Record<string, string | undefined> = {},
): { env: Record<string, string>; tokens: Record<string, string> } {
  const env: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  for (const a of accounts) {
    const spec = SERVICE_ACCOUNT_ENV[a.role];
    if (!spec) continue;
    const token = devServiceToken(a);
    tokens[a.role] = token;
    for (const k of spec.id ?? []) env[k] = base[k] ?? a.id;
    for (const k of spec.token ?? []) env[k] = base[k] ?? token;
    for (const k of spec.apiUrl ?? []) env[k] = base[k] ?? apiUrl;
  }
  return { env, tokens };
}
