/**
 * Point d'entrée de l'API : charge la configuration (`@biovigil/config`, refus du bouchon OIDC en
 * production), crée l'application et écoute.
 *
 * @packageDocumentation
 */
import { Logger } from '@nestjs/common';
import { createApiApplication } from './app.module.js';
import { loadApiConfig } from './m0-core/core.module/index.js';

async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  // Modules BioVigil (M1 … M7) : enregistrés ici par leur manifeste lorsqu'ils seront livrés.
  const app = await createApiApplication({ config, modules: [] });
  await app.listen({ port: config.API_PORT, host: config.API_HOST });
  new Logger('BioVigil').log(
    `API à l'écoute sur ${config.API_HOST}:${config.API_PORT} (région ${config.DATA_REGION}, OIDC ${config.OIDC_MODE})`,
  );
}

bootstrap().catch((error: unknown) => {
  // Aucune valeur de configuration ni message d'erreur détaillé (risque de secret ou de PII).
  const kind = error instanceof Error ? error.name : 'erreur';
  console.error(`Démarrage de l'API impossible : ${kind}`);
  process.exit(1);
});
