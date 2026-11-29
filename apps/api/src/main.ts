/**
 * Point d'entrée de l'API : charge la configuration (`@biovigil/config`, refus du bouchon OIDC en
 * production), ouvre la base (rôles et attributions, lot M0-13), crée l'application et écoute.
 *
 * @packageDocumentation
 */
import { Logger } from '@nestjs/common';
import { ConfigError } from '@biovigil/config';
import {
  createPdfRenderer,
  loadPdfRendererConfig,
  type PdfRenderer,
} from '@biovigil/documents/render/pdf';
import { createObjectBackend, loadStorageConfig } from '@biovigil/documents/storage';
import { syncRoleCatalog } from '@biovigil/identity/authz';
import { localSecurityFromEnv } from '@biovigil/security';
import { PrismaClient } from '@prisma/client';
import { createApiApplication, type ApiModuleRegistration } from './app.module.js';
import { loadApiConfig } from './m0-core/core.module/index.js';
import { ManifestRegistry } from './m0-core/manifest-loader/index.js';
import { createPlatformServices } from './m0-core/platform/index.js';

async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  const logger = new Logger('BioVigil');
  const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL });
  // Modules BioVigil (M1 … M7) : enregistrés ici par leur manifeste lorsqu'ils seront livrés.
  const modules: ApiModuleRegistration[] = [];
  // Catalogue des rôles : aligné automatiquement hors production. En production, un écart est
  // signalé mais n'est appliqué qu'avec l'audit (`audit.record`, lot M0-17) : valeur prudente.
  const production = config.NODE_ENV === 'production';
  const changes = await syncRoleCatalog(db, new ManifestRegistry(modules.map((m) => m.manifest)), {
    dryRun: production,
  });
  if (production && changes.length > 0) {
    logger.warn(
      `catalogue des rôles non aligné (${changes.length} rôle(s)) : synchronisation auditée requise`,
    );
  }
  // Audit, bus et stockage réels (M0-17/19, M0-20, M0-18). Hors production : KEK locales
  // (`PII_LOCAL_KEKS`) et stockage local WORM simulé possible (`STORAGE_DRIVER=local`). En
  // production, le fournisseur de KEK du coffre de clés n'est pas encore livré : les services ne
  // sont pas montés et les écritures auditées restent désactivées (valeur prudente).
  const platform = production
    ? undefined
    : (() => {
        const security = localSecurityFromEnv();
        const storage = loadStorageConfig();
        return (deps: { authz: Parameters<typeof createPlatformServices>[0]['authz'] }) =>
          createPlatformServices({
            db,
            authz: deps.authz,
            manifests: modules.map((m) => m.manifest),
            keyProvider: security.keyProvider,
            objectBackend: createObjectBackend(storage),
          });
      })();
  if (!platform) logger.warn('services de plateforme non montés (coffre de clés à livrer)');
  // Moteur PDF/A (M0-27) : `PDF_RENDERER=libreoffice` en développement, Gotenberg
  // (`GOTENBERG_URL`) ailleurs. Sans moteur configuré, les versions approuvées restent `approved`.
  let renderer: PdfRenderer | undefined;
  try {
    renderer = createPdfRenderer(loadPdfRendererConfig());
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    logger.warn('moteur PDF/A non configuré : aucun passage à « signed »');
  }
  const app = await createApiApplication({
    config,
    modules,
    db,
    ...(platform ? { platform } : {}),
    ...(renderer ? { documents: { renderer } } : {}),
  });
  await app.listen({ port: config.API_PORT, host: config.API_HOST });
  logger.log(
    `API à l'écoute sur ${config.API_HOST}:${config.API_PORT} (région ${config.DATA_REGION}, OIDC ${config.OIDC_MODE})`,
  );
}

bootstrap().catch((error: unknown) => {
  // Aucune valeur de configuration ni message d'erreur détaillé (risque de secret ou de PII).
  const kind = error instanceof Error ? error.name : 'erreur';
  console.error(`Démarrage de l'API impossible : ${kind}`);
  process.exit(1);
});
