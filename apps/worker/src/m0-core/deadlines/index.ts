/**
 * Cycles des échéances du travailleur (M0-45) : tâche BullMQ répétée chaque minute qui détecte
 * les manquements et envoie les rappels et escalades dus (`DeadlineScheduler`). Les écritures
 * sont auditées (`AuditService`) et les événements `core.deadline.*` passent par l'outbox.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { ConnectionOptions } from 'bullmq';
import type { AuditService, Clock, EventBus } from '@biovigil/contracts';
import {
  DeadlineScheduler,
  DeadlineSchedulerRunner,
  type DeadlineAlertDispatcher,
  type TickReport,
} from '@biovigil/deadlines';

/** Options des cycles des échéances. */
export interface DeadlinesWorkerOptions {
  prisma: PrismaClient;
  bus: EventBus;
  audit: AuditService;
  connection: ConnectionOptions;
  clock?: Clock;
  dispatcher?: DeadlineAlertDispatcher;
  queueName?: string;
  everyMs?: number;
  onTick?: (report: TickReport) => void;
  onError?: (error: unknown) => void;
}

/** Cycles des échéances assemblés. */
export interface DeadlinesWorker {
  scheduler: DeadlineScheduler;
  runner: DeadlineSchedulerRunner;
}

/** Crée le travailleur d'échéances (non démarré). */
export function createDeadlinesWorker(opts: DeadlinesWorkerOptions): DeadlinesWorker {
  const scheduler = new DeadlineScheduler({
    prisma: opts.prisma,
    bus: opts.bus,
    audit: opts.audit,
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.dispatcher ? { dispatcher: opts.dispatcher } : {}),
    ...(opts.onError ? { onError: (_id: string, e: unknown) => opts.onError?.(e) } : {}),
  });
  const runner = new DeadlineSchedulerRunner({
    scheduler,
    connection: opts.connection,
    ...(opts.queueName ? { queueName: opts.queueName } : {}),
    ...(opts.everyMs ? { everyMs: opts.everyMs } : {}),
    ...(opts.onTick ? { onTick: opts.onTick } : {}),
    ...(opts.onError ? { onError: opts.onError } : {}),
  });
  return { scheduler, runner };
}
