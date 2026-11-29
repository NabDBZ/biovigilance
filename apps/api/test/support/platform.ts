/**
 * Application de test avec les services de plateforme réels (audit PostgreSQL chaîné, bus à
 * outbox, stockage local WORM simulé) sur une base jetable. Données synthétiques seulement.
 */
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { UUID } from '@biovigil/contracts';
import { LocalFsObjectBackend } from '@biovigil/documents/storage';
import { syncRoleCatalog } from '@biovigil/identity/authz';
import { LocalKeyProvider } from '@biovigil/security';
import { createApiApplication, type ApiAppOptions } from '../../src/app.module.js';
import { devStubToken } from '../../src/m0-core/context/authenticator.js';
import { loadApiConfig } from '../../src/m0-core/core.module/index.js';
import { ManifestRegistry } from '../../src/m0-core/manifest-loader/index.js';
import {
  createPlatformServices,
  type PlatformServices,
  type PlatformServicesOptions,
} from '../../src/m0-core/platform/index.js';
import { createScratchDb, type ScratchDb } from './scratch-db.js';

/** Base publique des URL signées du pilote local (chemin servi par l'API). */
export const LOCAL_PUBLIC_BASE = 'http://127.0.0.1/api/v1/m0/files/local';

/** Environnement de test. */
export interface PlatformTestEnv {
  db: ScratchDb;
  app: NestFastifyApplication;
  platform: PlatformServices;
  root: string;
  /** Crée un utilisateur actif synthétique, avec un rôle approuvé en base. */
  user(role?: string, name?: string): Promise<UUID>;
  /** En-têtes d'un utilisateur (bouchon OIDC ; seule la base fait foi pour les rôles). */
  as(id: UUID, roles?: string[]): Record<string, string>;
  close(): Promise<void>;
}

/** Options supplémentaires de l'application. */
export interface PlatformTestOptions {
  now?: () => Date;
  app?: Partial<ApiAppOptions>;
}

export async function createPlatformTestEnv(
  label: string,
  opts: PlatformTestOptions = {},
): Promise<PlatformTestEnv> {
  const db = await createScratchDb(label);
  await syncRoleCatalog(db.prisma, new ManifestRegistry());
  const root = await mkdtemp(path.join(os.tmpdir(), `biovigil-api-${label}-`));
  const keyProvider = new LocalKeyProvider(
    { 'kek-test': new Uint8Array(randomBytes(32)) },
    'kek-test',
  );
  const objectBackend = new LocalFsObjectBackend({
    root,
    bucket: 'biovigil-test',
    signingKey: 'cle-de-test-synthetique-non-secrete-0123456789',
    publicBaseUrl: LOCAL_PUBLIC_BASE,
  });
  let platform: PlatformServices | undefined;
  const app = await createApiApplication({
    config: loadApiConfig({ NODE_ENV: 'test', DATABASE_URL: db.url, OIDC_MODE: 'dev-stub' }),
    db: db.prisma,
    ...(opts.now ? { now: opts.now } : {}),
    ...opts.app,
    platform: ({ authz }) => {
      const options: PlatformServicesOptions = {
        db: db.prisma,
        authz,
        keyProvider,
        objectBackend,
        ...(opts.now ? { now: opts.now } : {}),
      };
      platform = createPlatformServices(options);
      return platform;
    },
  });
  return {
    db,
    app,
    platform: platform as PlatformServices,
    root,
    async user(role, name) {
      const n = randomBytes(4).toString('hex');
      const u = await db.prisma.user.create({
        data: {
          oidcIssuer: 'https://idp.example.test/synthetique',
          oidcSubject: `synthetic-${n}`,
          email: `api.${n}@example.test`,
          displayName: name ?? `Utilisateur fictif ${n}`,
          status: 'active',
          // Compte d'inspecteur : date de fin d'accès obligatoire (M0 §4.1).
          ...(role === 'read_only_auditor'
            ? { accessExpiresAt: new Date(Date.now() + 10 * 86_400_000) }
            : {}),
        },
      });
      if (role) {
        await db.prisma.userRoleAssignment.create({
          data: {
            userId: u.id,
            roleCode: role,
            validFrom: new Date('2026-01-01T00:00:00Z'),
            requestedBy: u.id,
            approvedBy: '019acb00-0000-7000-8000-0000000fffff',
          },
        });
      }
      return u.id as UUID;
    },
    as(id, roles = ['qa', 'pv_head', 'regulatory_affairs']) {
      return {
        authorization: `Bearer ${devStubToken({ sub: id, roles: roles as never })}`,
      };
    },
    async close() {
      await app.close();
      await db.drop();
      await rm(root, { recursive: true, force: true });
    },
  };
}
