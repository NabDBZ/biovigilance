/**
 * Assemblage de l'API à partir de l'environnement (`main.ts`, test de fumée, démarrage local) :
 * configuration (`@biovigil/config`), base, catalogue des rôles, services de plateforme réels
 * (audit, bus, stockage WORM), dépôt documentaire et PDF/A, signatures électroniques
 * (réauthentification OIDC), sessions et comptes de service, référentiels, tâches, échéances et
 * notifications.
 *
 * Aucune valeur de configuration n'est journalisée (risque de secret).
 *
 * @packageDocumentation
 */
import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { ConfigError } from '@biovigil/config';
import {
  createPdfRenderer,
  loadPdfRendererConfig,
  type PdfRenderer,
} from '@biovigil/documents/render/pdf';
import { createObjectBackend, loadStorageConfig } from '@biovigil/documents/storage';
import {
  InMemoryReauthPendingStore,
  InMemoryReauthStampStore,
  OidcCodeExchanger,
  ReauthCoordinator,
  RedisReauthPendingStore,
  RedisReauthStampStore,
  type ReauthIdentityProvider,
} from '@biovigil/esign';
import { syncRoleCatalog } from '@biovigil/identity/authz';
import { OidcIdentityProvider, type IdentityProvider } from '@biovigil/identity/oidc';
import { localSecurityFromEnv } from '@biovigil/security';
import { PrismaClient } from '@prisma/client';
import { Redis } from 'ioredis';
import {
  createApiApplication,
  type ApiAppOptions,
  type ApiModuleRegistration,
} from '../../app.module.js';
import { identityProviderFromConfig } from '../auth/index.js';
import { corsOrigins, loadApiConfig, type ApiConfig } from '../core.module/index.js';
import { ManifestRegistry } from '../manifest-loader/index.js';
import { createPlatformServices } from './index.js';
import { M0_MANIFEST } from './m0-manifest.js';
import { businessModules } from '../../modules/index.js';
import { connectionFromUrl, createModuleConsumers } from '@biovigil/events';
import type { PlatformServices } from './index.js';
import { PrivacyMonitor, reportingRenderer } from './privacy-security.js';
import { seedPrivacyRetentionClasses } from '../privacy/seed.js';
import type { HardeningOptions } from '../security/hardening.js';

/** API assemblée. */
export interface ApiRuntime {
  config: ApiConfig;
  app: NestFastifyApplication;
  db: PrismaClient;
  /** Ferme l'application, Redis et la base. */
  close(): Promise<void>;
}

/** Options de l'assemblage. */
export interface AssembleApiOptions {
  /** Fournisseur d'identité (sinon : Entra ID selon la configuration). */
  identityProvider?: IdentityProvider;
  /** Modules BioVigil (M1 … M7) enregistrés par leur manifeste. */
  modules?: ApiModuleRegistration[];
  /** `false` : ne monte pas les modules métier du registre (tests de la coquille). */
  businessModules?: boolean;
  logger?: Pick<Logger, 'log' | 'warn'>;
}

/**
 * Durcissement HTTP (`API_HARDENING=on|off`, défaut : actif en production seulement). Le secret
 * CSRF (`API_CSRF_SECRET`, 32 caractères minimum) est exigé lorsqu'il est actif.
 * Écart connu : le jeton CSRF des sessions à témoin n'a pas encore de route d'émission côté
 * contrat (`2026-12-01-m0-confidentialite-montage`, suite) : hors production, le durcissement
 * reste désactivé par défaut pour ne pas refuser les écritures de l'application web.
 */
export function hardeningFromEnv(
  config: ApiConfig,
  env: Record<string, string | undefined>,
): HardeningOptions | undefined {
  const on = (env.API_HARDENING ?? (config.NODE_ENV === 'production' ? 'on' : 'off')) === 'on';
  if (!on) return undefined;
  const secret = env.API_CSRF_SECRET ?? '';
  if (secret.length < 32) throw new Error('API_CSRF_SECRET (32 caractères minimum) requis');
  return {
    allowedOrigins: [new URL(config.WEB_BASE_URL).origin, ...corsOrigins(config)],
    csrfSecret: new TextEncoder().encode(secret),
  };
}

/** Page de retour de la réauthentification de signature. */
export function esignReauthRedirectUri(config: ApiConfig): string {
  return (
    config.ESIGN_REAUTH_REDIRECT_URI ??
    `${config.WEB_BASE_URL.replace(/\/$/, '')}/fr/documents/sign/callback`
  );
}

/**
 * Fournisseur de l'émetteur OIDC de développement (`DEV_OIDC_ISSUER_URL`, hors production et
 * validation : la configuration le refuse), ou `undefined`.
 */
export function devIdentityProvider(config: ApiConfig): OidcIdentityProvider | undefined {
  if (!config.DEV_OIDC_ISSUER_URL || !config.OIDC_CLIENT_ID) return undefined;
  if (config.NODE_ENV === 'production' || config.NODE_ENV === 'validation') return undefined;
  return new OidcIdentityProvider({
    name: 'dev-oidc',
    issuer: config.DEV_OIDC_ISSUER_URL,
    clientId: config.OIDC_CLIENT_ID,
    ...(config.OIDC_CLIENT_SECRET ? { clientSecret: config.OIDC_CLIENT_SECRET } : {}),
  });
}

/** Vrai si le fournisseur sait vérifier un jeton d'identité frais (`OidcIdentityProvider`). */
function canReauthenticate(
  provider: IdentityProvider,
): provider is IdentityProvider & ReauthIdentityProvider {
  return typeof (provider as Partial<ReauthIdentityProvider>).verifyIdToken === 'function';
}

/** Coordinateur de réauthentification de signature (absent sans fournisseur ni client OIDC). */
function esignOptions(
  config: ApiConfig,
  provider: IdentityProvider | undefined,
  redis: Redis | undefined,
): ApiAppOptions['esign'] | undefined {
  if (!provider || !config.OIDC_CLIENT_ID || !canReauthenticate(provider)) return undefined;
  const reauth = new ReauthCoordinator({
    provider,
    exchanger: new OidcCodeExchanger({
      issuer: provider.issuer,
      clientId: config.OIDC_CLIENT_ID,
      ...(config.OIDC_CLIENT_SECRET ? { clientSecret: config.OIDC_CLIENT_SECRET } : {}),
    }),
    pending: redis ? new RedisReauthPendingStore(redis) : new InMemoryReauthPendingStore(),
    redirectUri: esignReauthRedirectUri(config),
  });
  return {
    reauth,
    stamps: redis ? new RedisReauthStampStore(redis) : new InMemoryReauthStampStore(),
  };
}

/** Assemble et initialise l'API (sans l'écouter). */
export async function assembleApi(
  env: Record<string, string | undefined> = process.env,
  options: AssembleApiOptions = {},
): Promise<ApiRuntime> {
  const config = loadApiConfig(env);
  const logger = options.logger ?? new Logger('BioVigil');
  const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL });
  const redis = config.REDIS_URL
    ? new Redis(config.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: 2 })
    : undefined;
  const closeAll = async () => {
    redis?.disconnect();
    await db.$disconnect();
  };
  try {
    // Manifeste de M0 d'abord (types d'entités, règles `CORE_*`, événements `core.*`).
    const production0 = config.NODE_ENV === 'production';
    const modules: ApiModuleRegistration[] = [
      { manifest: M0_MANIFEST },
      // Modules métier (M1 à M8) : registre `apps/api/src/modules`. Désactivable pour les tests
      // de la coquille (`options.businessModules === false`).
      ...(options.businessModules === false
        ? []
        : businessModules({
            config,
            env,
            db,
            ...(redis ? { redis } : {}),
            platformMounted: !production0,
            warn: (m) => logger.warn(m),
          })),
      ...(options.modules ?? []),
    ];
    // Catalogue des rôles : aligné automatiquement hors production. En production, un écart est
    // signalé mais n'est appliqué qu'avec l'audit : valeur prudente.
    const production = config.NODE_ENV === 'production';
    const changes = await syncRoleCatalog(
      db,
      new ManifestRegistry(modules.map((m) => m.manifest)),
      { dryRun: production },
    );
    if (production && changes.length > 0) {
      logger.warn(
        `catalogue des rôles non aligné (${changes.length} rôle(s)) : synchronisation auditée requise`,
      );
    }
    // Audit, bus et stockage réels. Hors production : KEK locales (`PII_LOCAL_KEKS`) et stockage
    // local WORM simulé possible (`STORAGE_DRIVER=local`). En production, le fournisseur de KEK
    // du coffre de clés n'est pas encore livré : services non montés (valeur prudente).
    const created: { platform?: PlatformServices } = {};
    const privacy = new PrivacyMonitor();
    await seedPrivacyRetentionClasses(db);
    const platform = production
      ? undefined
      : (() => {
          const security = localSecurityFromEnv(env);
          const storage = loadStorageConfig(env);
          return (deps: { authz: Parameters<typeof createPlatformServices>[0]['authz'] }) =>
            (created.platform = createPlatformServices({
              db,
              authz: deps.authz,
              manifests: modules.map((m) => m.manifest),
              keyProvider: security.keyProvider,
              blindIndexKey: security.blindIndexKey,
              objectBackend: createObjectBackend(storage),
              onAudit: privacy.onAudit,
            }));
        })();
    if (!platform) logger.warn('services de plateforme non montés (coffre de clés à livrer)');
    // Moteur PDF/A : `PDF_RENDERER=libreoffice` en développement, Gotenberg ailleurs.
    let renderer: PdfRenderer | undefined;
    try {
      renderer = reportingRenderer(
        createPdfRenderer(loadPdfRendererConfig(env)),
        () => created.platform,
      );
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      logger.warn('moteur PDF/A non configuré : aucun passage à « signed »');
    }
    const provider =
      options.identityProvider ?? devIdentityProvider(config) ?? identityProviderFromConfig(config);
    const esign = platform ? esignOptions(config, provider, redis) : undefined;
    if (platform && !esign) logger.warn('signatures électroniques non montées (OIDC à configurer)');
    const hardening = hardeningFromEnv(config, env);
    const app = await createApiApplication({
      config,
      modules,
      db,
      privacy,
      ...(hardening ? { hardening } : {}),
      ...(platform ? { platform } : {}),
      ...(renderer ? { documents: { renderer } } : {}),
      ...(esign ? { esign } : {}),
      // Référentiels, tâches, échéances et notifications : écritures auditées (plateforme exigée).
      ...(platform
        ? { referentials: true, tasks: true, deadlines: true, notifications: true }
        : {}),
      ...(provider ? { auth: { identityProvider: provider, ...(redis ? { redis } : {}) } } : {}),
    });
    // Consommateurs des modules métier (décision 2026-11-29b) : une file par module, relais unique
    // dans le travailleur. `API_EVENT_CONSUMERS=off` les désactive (tests de la coquille).
    const consumerModules = [
      ...new Set(
        modules
          .filter((m) => m.manifest.module !== 'm0' && (m.manifest.subscriptions?.length ?? 0) > 0)
          .map((m) => m.manifest.module),
      ),
    ];
    const consumers =
      created.platform &&
      config.REDIS_URL &&
      env.API_EVENT_CONSUMERS !== 'off' &&
      consumerModules.length
        ? createModuleConsumers({
            bus: created.platform.events,
            connection: connectionFromUrl(config.REDIS_URL),
            modules: consumerModules,
            ...(env.EVENTS_QUEUE_NAME ? { queueName: env.EVENTS_QUEUE_NAME } : {}),
          })
        : undefined;
    consumers?.start();
    return {
      config,
      app,
      db,
      async close() {
        await consumers?.close();
        await app.close();
        await closeAll();
      },
    };
  } catch (error) {
    await closeAll();
    throw error;
  }
}
