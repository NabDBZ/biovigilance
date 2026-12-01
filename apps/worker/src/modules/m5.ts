/**
 * Tâches de fond de M5 (veille et homologations) dans le travailleur, pour `WORKER_MODULES` :
 *
 * - file `m5-ingestion` : exécutions des connecteurs (une à la fois), tâches répétées pour les
 *   sources **actives** seulement (aucune par défaut, QO-57), aucun appel réseau par défaut ;
 * - file `m5-clocks` : passe quotidienne des horloges de norme (lot M5-04) ;
 * - commandes vers l'API de M5 par la file `m5-api` (application des exécutions, horloges).
 *
 * `M5_WORKER=off` désactive le module (défaut sous `NODE_ENV=test`, sauf `M5_WORKER=on`). Sans stockage objet configuré, les réponses brutes ne
 * peuvent pas être conservées : toute exécution échoue (aucune observation sans preuve).
 *
 * @packageDocumentation
 */
import { ConfigError } from '@biovigil/config';
import { createObjectBackend, loadStorageConfig } from '@biovigil/documents/storage';
import { M5ClocksRunner } from '../m5/clocks/clocks.js';
import { M5IngestionRunner } from '../m5/runner/ingestion.js';
import { BullCommandSink } from '../m5/runner/queue-sink.js';
import {
  BackendRawStore,
  PrismaM5SourceRepository,
  UnavailableRawStore,
  type M5SourcePrisma,
  type RawStore,
} from '../m5/runner/sources.js';
import type { WorkerModuleFactory } from './index.js';

function rawStoreFromEnv(env: Record<string, string | undefined>): RawStore {
  try {
    return new BackendRawStore(createObjectBackend(loadStorageConfig(env)));
  } catch (error) {
    if (error instanceof ConfigError) return new UnavailableRawStore();
    throw error;
  }
}

/** Fabrique du module M5 du travailleur. */
export const m5WorkerModule: WorkerModuleFactory = (ctx) => {
  const flag = ctx.env.M5_WORKER ?? (ctx.env.NODE_ENV === 'test' ? 'off' : 'on');
  if (flag === 'off') return undefined;
  const sink = new BullCommandSink(ctx.connection, ctx.queuePrefix);
  const ingestion = new M5IngestionRunner({
    sources: new PrismaM5SourceRepository(ctx.prisma as unknown as M5SourcePrisma),
    rawStore: rawStoreFromEnv(ctx.env),
    sink,
    // Secrets des sources : seuls les noms `M5_S<nn>_*` sont lisibles par un connecteur.
    secret: (name) => (/^M5_S\d{2}_[A-Z_]+$/.test(name) ? ctx.env[name] : undefined),
    connection: ctx.connection,
    queuePrefix: ctx.queuePrefix,
    ...(ctx.onError ? { onError: ctx.onError } : {}),
  });
  const clocks = new M5ClocksRunner({
    sink,
    connection: ctx.connection,
    queuePrefix: ctx.queuePrefix,
    ...(ctx.onError ? { onError: ctx.onError } : {}),
  });
  return {
    name: 'm5',
    async start() {
      await ingestion.start();
      await clocks.start();
    },
    async close() {
      await clocks.close();
      await ingestion.close();
      await sink.close();
    },
  };
};
