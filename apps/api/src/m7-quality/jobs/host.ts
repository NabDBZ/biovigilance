/**
 * Hébergement de la file des tâches planifiées de M7 (`m7-jobs`) par le processus API
 * (décision 2026-11-29b, sur le modèle de la file M6 et de `createModuleConsumers`) : les
 * processeurs sont des services de M7 qui vivent dans `apps/api` ; le pilote BullMQ est
 * `createQueueDriver` de `@biovigil/events` (demande `2026-11-29-m5-files-api.md`, acceptée).
 *
 * Travaux hébergés (mêmes noms et intervalles que `apps/worker/src/m7/**`) :
 * - `m7.reviews.daily` : formations échues (`TrainingService.markOverdue`) et CAPA à échéance
 *   prochaine (`CapaService.announceDueSoon`) ;
 * - `m7.offline_kit.daily` : trousse hors ligne de continuité (`ContinuityService.offlineKit`).
 *
 * La veille des lignes directrices (`m7.guidance_watch.monthly`) lit des pages publiques de
 * Santé Canada et de LégisQuébec : intégration externe, non hébergée tant que l'état des
 * empreintes n'a pas de dépôt (avertissement explicite, aucune lecture réseau en développement).
 *
 * Branchement seulement : aucune logique métier ici.
 *
 * @packageDocumentation
 */
import {
  Inject,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { RequestContext, UUID } from '@biovigil/contracts';
import type { DriverQueue, DriverWorker, QueueDriver } from '@biovigil/events';
import { M7_TOKENS } from '../common/tokens.js';
import type { M7Services } from '../services.js';

/** File des tâches de M7 (même nom que le travailleur). */
export const M7_JOBS_QUEUE = 'm7-jobs';
const DAY_MS = 86_400_000;

/** Permissions techniques du compte de service des tâches de M7 (jamais de signature). */
export const M7_JOBS_SERVICE_PERMISSIONS = [
  'm7.offline_kit.read',
  'core.deadline.read',
  'core.task.create',
] as const;

/** Contexte du compte de service des tâches de M7. */
export function m7JobsContext(accountId: string): RequestContext {
  return {
    actor: {
      kind: 'service',
      id: accountId as UUID,
      roles: ['svc_m7_quality'],
      permissions: new Set(M7_JOBS_SERVICE_PERMISSIONS),
    },
    locale: 'fr',
    correlationId: `svc:m7-jobs:${Date.now().toString(36)}`,
  };
}

/** Travail planifié de M7. */
export interface M7HostedJob {
  name: string;
  everyMs: number;
  run(): Promise<Record<string, number>>;
}

/** Travaux hébergés, sur les services de M7. */
export function m7HostedJobs(services: M7Services, ctx: () => RequestContext): M7HostedJob[] {
  return [
    {
      name: 'm7.reviews.daily',
      everyMs: DAY_MS,
      async run() {
        const overdue = await services.training.markOverdue(ctx());
        const dueSoon = await services.capas.announceDueSoon(ctx());
        return { trainingOverdue: overdue.length, capaDueSoon: dueSoon.length };
      },
    },
    {
      name: 'm7.offline_kit.daily',
      everyMs: DAY_MS,
      async run() {
        const kit = await services.continuity.offlineKit(ctx());
        return { exported: 1, openDeadlines: kit.worklist.openDeadlines };
      },
    },
  ];
}

/** Options de l'hébergement. */
export interface M7JobsHostOptions {
  driver: QueueDriver;
  serviceAccountId: string;
  queueName?: string;
  onError?: (e: unknown) => void;
}

const OPTIONS = 'biovigil:m7:jobs:HostOptions';

/** Démarre la file à l'initialisation de l'API, l'arrête à la fermeture. */
class M7JobsHost implements OnModuleInit, OnModuleDestroy {
  private queue?: DriverQueue<Record<string, never>>;
  private worker?: DriverWorker;

  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(OPTIONS) private readonly opts: M7JobsHostOptions,
  ) {}

  async onModuleInit(): Promise<void> {
    const services = this.moduleRef.get<M7Services>(M7_TOKENS.services, { strict: false });
    const jobs = m7HostedJobs(services, () => m7JobsContext(this.opts.serviceAccountId));
    const byName = new Map(jobs.map((j) => [j.name, j]));
    const name = this.opts.queueName ?? M7_JOBS_QUEUE;
    this.queue = this.opts.driver.queue(name);
    for (const j of jobs) await this.queue.repeat?.(j.name, j.everyMs, j.name);
    this.worker = this.opts.driver.worker(
      name,
      async (_data, jobName) => (byName.get(jobName) ? byName.get(jobName)?.run() : {}),
      { ...(this.opts.onError ? { onError: this.opts.onError } : {}) },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}

/** Module Nest de l'hébergement (importé à côté de `M7QualityModule`). */
@Module({})
export class M7JobsHostModule {
  static forRoot(quality: DynamicModule, opts: M7JobsHostOptions): DynamicModule {
    return {
      module: M7JobsHostModule,
      imports: [quality],
      providers: [{ provide: OPTIONS, useValue: opts }, M7JobsHost],
      // Ré-exporte le module qualité : l'API d'agrégats de M7 (M8) l'importe par ce module.
      exports: [quality],
    };
  }
}
