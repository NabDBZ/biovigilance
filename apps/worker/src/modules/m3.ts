/**
 * Tâches de fond de M3 dans le travailleur : déclaration de la passe quotidienne répétée
 * (`m3-daily`, 02 h HE, heures creuses du NCBI, REQ-M3-020) dans la file BullMQ `m3-literature`.
 * Le consommateur est hébergé par l'API (`apps/api/src/modules/m3.ts`, décision 2026-11-29b) :
 * le travailleur ne fait qu'ordonnancer.
 *
 * Variables : `M3_SCHEDULER=off` (aucune déclaration), `M3_DAILY_QUEUE_NAME` (défaut
 * `m3-literature`, même valeur que l'API).
 *
 * @packageDocumentation
 */
import { M3_QUEUE, M3SchedulerQueue } from '../m3/scheduler.js';
import type { WorkerModuleFactory } from './index.js';

/** Nom de la file : variable, sinon `m3-literature` (préfixe de test : `<préfixe>-m3-literature`). */
export function m3QueueName(env: Record<string, string | undefined>, prefix: string): string {
  if (env.M3_DAILY_QUEUE_NAME) return env.M3_DAILY_QUEUE_NAME;
  return prefix === 'biovigil' ? M3_QUEUE : `${prefix}-${M3_QUEUE}`;
}

/** Fabrique de M3 pour `WORKER_MODULES`. */
export const m3WorkerModule: WorkerModuleFactory = (ctx) => {
  if (ctx.env.M3_SCHEDULER === 'off') return undefined;
  let queue: M3SchedulerQueue | undefined;
  return {
    name: 'm3',
    async start() {
      queue = new M3SchedulerQueue(
        ctx.connection,
        { now: () => new Date() },
        m3QueueName(ctx.env, ctx.queuePrefix),
      );
      queue.queue.on('error', (e) => ctx.onError?.(e));
      await queue.schedule();
    },
    async close() {
      await queue?.close();
    },
  };
};
