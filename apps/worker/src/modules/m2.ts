/**
 * Tâches de fond de M2 dans le travailleur (registre `WORKER_MODULES`) :
 *
 * - `M2AsrQueue` (planificateur des RSA, M2-04) : son processeur est `AsrScheduler.tick` de l'API,
 *   appelé par `POST /api/v1/m2/jobs/asr_tick/run` ;
 * - files répétées de la détection (M2-12), de la veille étrangère (M2-15) et des engagements de
 *   PGR en retard (M2-19), sur le même principe.
 *
 * Le code métier de M2 vit dans `apps/api` (décision AM du 2026-11-29) : le travailleur ordonnance
 * et l'API exécute, sous le compte de service du travailleur. Configuration :
 * `M2_INTERNAL_API_URL` et `M2_WORKER_SERVICE_TOKEN` (absents : module non démarré) ;
 * `M2_JOBS_EVERY_MS` (facultatif, défaut une heure).
 *
 * File `m2.ai_draft` (IA-01 lot L4) : génération assistée des sections du RSA, exécutée par
 * `POST /api/v1/m2/ai-drafts/process` ; `M2_AI_DRAFT_EVERY_MS` (facultatif, défaut 30 s).
 *
 * @packageDocumentation
 */
import { M2_ASR_QUEUE, M2_ASR_TICK_EVERY_MS, M2AsrQueue } from '../m2/asr-scheduler.js';
import { M2ApiJobsClient, M2RepeatQueue, type M2WorkerJob } from '../m2/api-jobs.js';
import {
  AI_DRAFT_EVERY_MS,
  AI_DRAFT_QUEUE,
  AiDraftClient,
  aiDraftQueue,
} from '../m2/ai-draft-queue.js';
import type { WorkerModuleFactory } from './index.js';

/** Files répétées de M2 autres que le planificateur des RSA. */
export const M2_REPEAT_JOBS: readonly { job: M2WorkerJob; queue: string }[] = [
  { job: 'detection_due', queue: 'm2-detection' },
  { job: 'foreign_watch_due', queue: 'm2-foreign-watch' },
  { job: 'commitments_overdue', queue: 'm2-rmp-commitments' },
];

/** Fabrique des tâches de fond de M2. */
export const m2WorkerModule: WorkerModuleFactory = (ctx) => {
  const baseUrl = ctx.env['M2_INTERNAL_API_URL'];
  const token = ctx.env['M2_WORKER_SERVICE_TOKEN'];
  if (!baseUrl || !token) return undefined;
  const everyMs = Number(ctx.env['M2_JOBS_EVERY_MS'] ?? '') || M2_ASR_TICK_EVERY_MS;
  const client = new M2ApiJobsClient({ baseUrl, token });
  const prefixed = (name: string) => (ctx.queuePrefix ? `${ctx.queuePrefix}-${name}` : name);
  const onError = ctx.onError;
  const asr = new M2AsrQueue({
    processor: {
      tick: async () => {
        const r = await client.run('asr_tick');
        return { created: r.counts['created'] ?? 0, locked: r.counts['locked'] ?? 0 };
      },
    },
    connection: ctx.connection,
    queueName: prefixed(M2_ASR_QUEUE),
    everyMs,
    ...(onError ? { onError } : {}),
  });
  const others = M2_REPEAT_JOBS.map(
    ({ job, queue }) =>
      new M2RepeatQueue({
        queueName: prefixed(queue),
        schedulerId: `${queue}-tick`,
        everyMs,
        connection: ctx.connection,
        run: () => client.run(job),
        ...(onError ? { onError } : {}),
      }),
  );
  others.push(
    aiDraftQueue({
      client: new AiDraftClient({ baseUrl, token }),
      queueName: prefixed(AI_DRAFT_QUEUE),
      everyMs: Number(ctx.env['M2_AI_DRAFT_EVERY_MS'] ?? '') || AI_DRAFT_EVERY_MS,
      connection: ctx.connection,
      ...(onError ? { onError } : {}),
    }),
  );
  return {
    name: 'm2',
    async start() {
      await asr.start();
      for (const q of others) await q.start();
    },
    async close() {
      for (const q of [...others].reverse()) await q.close();
      await asr.close();
    },
  };
};
