/**
 * Point d'entrée de l'API : charge la configuration (`@biovigil/config`, refus du bouchon OIDC en
 * production), ouvre la base (rôles et attributions, lot M0-13), crée l'application et écoute.
 *
 * @packageDocumentation
 */
import { Logger } from '@nestjs/common';
import { syncRoleCatalog } from '@biovigil/identity/authz';
import { PrismaClient } from '@prisma/client';
import { createApiApplication, type ApiModuleRegistration } from './app.module.js';
import { loadApiConfig } from './m0-core/core.module/index.js';
import { ManifestRegistry } from './m0-core/manifest-loader/index.js';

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
  // Audit et bus réels (M0-17, M0-20) : tant qu'ils manquent, les endpoints d'écriture des rôles
  // ne sont pas montés.
  const app = await createApiApplication({ config, modules, db });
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
