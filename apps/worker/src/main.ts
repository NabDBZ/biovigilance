/**
 * Point d'entrée du travailleur (`node dist/main.js`) : configuration par `@biovigil/config`
 * (`DATABASE_URL`, `REDIS_URL` ; aucun secret dans le code), démarrage du bus, des cycles des
 * échéances et des notifications, arrêt propre sur `SIGTERM`/`SIGINT` (cycle en cours terminé,
 * files et connexions fermées).
 *
 * @packageDocumentation
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ConfigError, baseEnvSchema, loadConfig } from '@biovigil/config';
import type { EventBus } from '@biovigil/contracts';
import { createObjectBackend, loadStorageConfig } from '@biovigil/documents/storage';
import { localSecurityFromEnv } from '@biovigil/security';
import { createWorkerAudit } from './m0-core/audit/index.js';
import { createWorker, type Worker, type WorkerOptions } from './worker.js';

/** Variables d'environnement du travailleur. */
export const workerEnvSchema = baseEnvSchema.extend({
  REDIS_URL: z.string().url(),
  WORKER_TICK_EVERY_MS: z.coerce.number().int().min(1000).optional(),
  /** URL de base de l'interface web (lien des courriels ; aucun secret). */
  WEB_BASE_URL: z.string().url().optional(),
});

/** Émetteur de signaux (le processus, ou un double de test). */
export interface SignalSource {
  once(signal: 'SIGTERM' | 'SIGINT', listener: () => void): unknown;
}

/** Travailleur en cours d'exécution. */
export interface RunningWorker {
  worker: Worker;
  /** Arrêt propre (idempotent). */
  stop(): Promise<void>;
  /** Résolue quand l'arrêt est terminé. */
  stopped: Promise<void>;
}

/**
 * Audit réel à partir de l'environnement (KEK locales `PII_LOCAL_KEKS`, stockage
 * `STORAGE_DRIVER`), hors production seulement : en production, le fournisseur de KEK du coffre
 * de clés n'est pas encore livré (valeur prudente : aucune écriture auditée). `undefined` si la
 * configuration manque.
 */
export function auditPlatformFromEnv(
  env: Record<string, string | undefined>,
  prisma: PrismaClient,
  onMissing: (reason: string) => void = () => undefined,
): WorkerOptions['platform'] {
  if (env.NODE_ENV === 'production') {
    onMissing('production');
    return undefined;
  }
  try {
    const security = localSecurityFromEnv(env);
    const backend = createObjectBackend(loadStorageConfig(env));
    return (bus: EventBus) => {
      const { audit } = createWorkerAudit({
        prisma,
        bus,
        keyProvider: security.keyProvider,
        objectBackend: backend,
      });
      return { audit, jobs: audit };
    };
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    onMissing('config');
    return undefined;
  }
}

/** Démarre le travailleur et installe l'arrêt sur signal. */
export async function runWorker(
  env: Record<string, string | undefined> = process.env,
  overrides: Partial<Omit<WorkerOptions, 'prisma' | 'redisUrl'>> = {},
  signals: SignalSource = process,
): Promise<RunningWorker> {
  const config = loadConfig(workerEnvSchema, env);
  const prisma = new PrismaClient({ datasourceUrl: config.DATABASE_URL });
  const platform = overrides.audit
    ? undefined
    : auditPlatformFromEnv(env, prisma, (reason) =>
        console.warn(`[worker] audit non configuré (${reason}) : écritures auditées refusées`),
      );
  const worker = createWorker({
    prisma,
    redisUrl: config.REDIS_URL,
    ...(platform ? { platform } : {}),
    ...(config.WORKER_TICK_EVERY_MS ? { tickEveryMs: config.WORKER_TICK_EVERY_MS } : {}),
    ...(config.WEB_BASE_URL ? { webBaseUrl: config.WEB_BASE_URL } : {}),
    onError: (error) => {
      // Codes seulement : jamais le message (il pourrait contenir une donnée).
      const code = (error as { code?: string })?.code ?? (error as Error)?.name ?? 'Error';
      console.error(`[worker] erreur ${code}`);
    },
    ...overrides,
  });
  let resolveStopped!: () => void;
  const stopped = new Promise<void>((r) => (resolveStopped = r));
  let stopping: Promise<void> | undefined;
  const stop = () => {
    stopping ??= (async () => {
      try {
        await worker.close();
      } finally {
        await prisma.$disconnect();
        resolveStopped();
      }
    })();
    return stopping;
  };
  await worker.start();
  signals.once('SIGTERM', () => void stop());
  signals.once('SIGINT', () => void stop());
  return { worker, stop, stopped };
}

/* c8 ignore start */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWorker().then(
    (running) => running.stopped.then(() => process.exit(0)),
    (error: unknown) => {
      console.error(`[worker] démarrage impossible : ${(error as Error)?.name ?? 'Error'}`);
      process.exit(1);
    },
  );
}
/* c8 ignore stop */
