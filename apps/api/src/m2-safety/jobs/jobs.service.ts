/**
 * Tâches de fond de M2 déclenchées par le travailleur (`POST /api/v1/m2/jobs/:job/run`, compte de
 * service) : le travailleur ordonnance (files BullMQ répétées, `apps/worker/src/modules/m2.ts`),
 * l'API exécute la logique (décision AM du 2026-11-29 : le code métier de M2 vit dans l'API).
 *
 * Chaque tâche est idempotente : la rejouer ne crée ni doublon ni second gel.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import { m2JobParamsSchema, type M2Job } from '@biovigil/contracts/m2';
import { fail, nowIso, parseInput, type M2Platform } from '../common/platform.js';

/** Exécuteur d'une tâche : compteurs nommés. */
export type M2JobRunner = (ctx: RequestContext) => Promise<Record<string, number>>;

/** Tâches de fond de M2. */
export class M2JobsService {
  private readonly runners = new Map<M2Job, M2JobRunner>();

  constructor(private readonly p: M2Platform) {}

  /** Inscrit l'exécuteur d'une tâche (assemblage des services). */
  register(job: M2Job, runner: M2JobRunner): void {
    this.runners.set(job, runner);
  }

  /** Exécute une tâche (compte de service ou système seulement). */
  async run(ctx: RequestContext, params: unknown) {
    const { job } = parseInput(m2JobParamsSchema, params);
    if (ctx.actor.kind === 'user') fail('FORBIDDEN', 'job_service_account_only', { job });
    const runner = this.runners.get(job);
    if (!runner) fail('INVALID_STATE', 'job_not_available', { job });
    const counts = await runner(ctx);
    return { job, ranAt: nowIso(this.p.clock), counts };
  }
}
