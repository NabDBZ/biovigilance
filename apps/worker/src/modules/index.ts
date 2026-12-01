/**
 * Registre des tâches de fond des modules métier (M1 à M8) dans le travailleur.
 *
 * Règle d'intégration (orchestrateur) : chaque module livre `apps/worker/src/modules/m<n>.ts`,
 * qui exporte une `WorkerModuleFactory`, et ajoute **une ligne** à `WORKER_MODULES`. Aucun module
 * ne modifie `worker.ts` ni `main.ts`. Une fabrique renvoie `undefined` si sa configuration manque.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AuditService, EventBus } from '@biovigil/contracts';
import type { ConnectionOptions } from 'bullmq';
import { m2WorkerModule } from './m2.js';
import { m3WorkerModule } from './m3.js';
import { m4WorkerModule } from './m4.js';
import { m5WorkerModule } from './m5.js';
import { m6WorkerModule } from './m6.js';
import { m8WorkerModule } from './m8.js';

/** Ce que le travailleur fournit à une fabrique de module. */
export interface WorkerModuleContext {
  prisma: PrismaClient;
  /** Bus (outbox) du travailleur. */
  bus: EventBus;
  audit: AuditService;
  connection: ConnectionOptions;
  /** Préfixe des files BullMQ (tests). */
  queuePrefix: string;
  env: Record<string, string | undefined>;
  onError?: (error: unknown) => void;
}

/** Tâches de fond d'un module : démarrées et arrêtées avec le travailleur. */
export interface WorkerModuleRuntime {
  name: string;
  start(): Promise<void>;
  close(): Promise<void>;
}

/** Fabrique d'un module du travailleur. */
export type WorkerModuleFactory = (ctx: WorkerModuleContext) => WorkerModuleRuntime | undefined;

/** Modules du travailleur, dans l'ordre M1 → M8. Une ligne par module. */
export const WORKER_MODULES: readonly WorkerModuleFactory[] = [
  // Une ligne par module, dans l'ordre M1 → M8 (évite les conflits de fusion).
  m2WorkerModule,
  m3WorkerModule,
  m4WorkerModule,
  m5WorkerModule,
  m6WorkerModule,
  m8WorkerModule,
];

/** Construit les tâches de fond des modules métier. */
export function workerModules(ctx: WorkerModuleContext): WorkerModuleRuntime[] {
  const out: WorkerModuleRuntime[] = [];
  for (const factory of WORKER_MODULES) {
    const runtime = factory(ctx);
    if (runtime) out.push(runtime);
  }
  return out;
}
