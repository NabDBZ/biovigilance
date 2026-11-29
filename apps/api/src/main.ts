/**
 * Point d'entrée de l'API : assemble l'application à partir de l'environnement
 * (`m0-core/platform/bootstrap.ts` : configuration, base, plateforme, documents, signatures,
 * authentification…) et écoute.
 *
 * @packageDocumentation
 */
import { Logger } from '@nestjs/common';
import { assembleApi } from './m0-core/platform/bootstrap.js';

async function bootstrap(): Promise<void> {
  const logger = new Logger('BioVigil');
  // Modules BioVigil (M1 … M7) : enregistrés ici par leur manifeste lorsqu'ils seront livrés.
  const runtime = await assembleApi(process.env, { modules: [], logger });
  const { config, app } = runtime;
  const shutdown = () => {
    void runtime.close().finally(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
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
