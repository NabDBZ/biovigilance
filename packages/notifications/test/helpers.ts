/**
 * Outils des tests du service de notifications : base PostgreSQL jetable
 * (`biovigil_m047_<suffixe>`) migrée avec `packages/db`, utilisateurs synthétiques (l'un porte
 * le nom « canari » qui ne doit jamais sortir dans un courriel). Données synthétiques seulement.
 */
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import pg from 'pg';
import type { PrismaClient } from '@prisma/client';
import type { Actor, Locale, RequestContext, UUID } from '@biovigil/contracts';

const run = promisify(execFile);
const DB_PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db');

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
export const hasDatabase = Boolean(TEST_DATABASE_URL);
export const hasRedis = Boolean(REDIS_URL);
if ((!hasDatabase || !hasRedis) && process.env.CI) {
  throw new Error(
    'TEST_DATABASE_URL et REDIS_URL sont obligatoires en CI pour @biovigil/notifications.',
  );
}

/** Valeur « canari » : ne doit jamais apparaître dans une notification ou une erreur. */
export const PII_CANARY = 'Canari-Tremblay-1957-03-14';

async function admin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Crée une base jetable migrée. */
export async function createMigratedDb(
  label: string,
): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `biovigil_m047_${label}_${randomBytes(4).toString('hex')}`;
  await admin((c) => c.query(`CREATE DATABASE "${name}"`));
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  await run(path.join(DB_PKG, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    cwd: DB_PKG,
    env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  return {
    url: url.toString(),
    drop: () =>
      admin((c) => c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)).then(() => undefined),
  };
}

export const USERS = {
  fr: '0190c000-0000-7000-8000-0000000000b1' as UUID,
  en: '0190c000-0000-7000-8000-0000000000b2' as UUID,
  pvHead: '0190c000-0000-7000-8000-0000000000b3' as UUID,
  gone: '0190c000-0000-7000-8000-0000000000b4' as UUID,
};

/** Utilisateurs synthétiques (le premier porte le nom canari) et rôle `pv_head`. */
export async function seedUsers(prisma: PrismaClient): Promise<void> {
  const rows: [UUID, string, Locale, 'active' | 'deactivated', string][] = [
    [USERS.fr, 'fr', 'fr', 'active', PII_CANARY],
    [USERS.en, 'en', 'en', 'active', 'Synthetic User'],
    [USERS.pvHead, 'pvhead', 'fr', 'active', 'Responsable PV synthétique'],
    [USERS.gone, 'gone', 'fr', 'deactivated', 'Ancien compte'],
  ];
  for (const [id, handle, locale, status, displayName] of rows) {
    await prisma.user.create({
      data: {
        id,
        oidcIssuer: 'https://idp.exemple.test',
        oidcSubject: `sub-${handle}`,
        email: `${handle}@exemple.test`,
        displayName,
        locale,
        status,
      },
    });
  }
  await prisma.role.create({
    data: { code: 'pv_head', labelKey: 'core.roles.pv_head', privileged: false, permissions: [] },
  });
  await prisma.userRoleAssignment.create({
    data: {
      userId: USERS.pvHead,
      roleCode: 'pv_head',
      requestedBy: USERS.en,
      validFrom: new Date('2020-01-01T00:00:00Z'),
    },
  });
}

/** Active ou désactive le canal courriel (flag `notifications.email_enabled`). */
export async function setEmailFlag(prisma: PrismaClient, enabled: boolean): Promise<void> {
  await prisma.featureFlag.upsert({
    where: { key: 'notifications.email_enabled' },
    create: {
      key: 'notifications.email_enabled',
      enabled,
      prudentDefault: false,
      descriptionKey: 'flags.notifications.email_enabled',
      ownerModule: 'm0',
    },
    update: { enabled },
  });
}

/** Contexte d'un utilisateur synthétique. */
export function userContext(id: UUID, locale: Locale = 'fr'): RequestContext {
  const actor: Actor = { kind: 'user', id, roles: [], permissions: new Set() };
  return { actor, locale, correlationId: `test-${randomBytes(4).toString('hex')}` };
}

/** Attend une erreur et retourne son code, sa clé et son texte sérialisé. */
export async function rejection(
  p: Promise<unknown> | (() => unknown),
): Promise<{ code: string; key: string; text: string }> {
  try {
    await (typeof p === 'function' ? p() : p);
  } catch (error) {
    const e = error as { code?: string; i18nKey?: string; message?: string; details?: unknown };
    return {
      code: e.code ?? 'NO_CODE',
      key: e.i18nKey ?? '',
      text: `${e.message ?? ''} ${JSON.stringify(e.details ?? null)}`,
    };
  }
  throw new Error('rejet attendu');
}
