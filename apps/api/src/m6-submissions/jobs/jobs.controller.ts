/**
 * `POST /api/v1/m6/jobs/:job/run` : tâches de fond de M6 commandées par le travailleur (compte de
 * service `svc_m6_submissions`, modèle de M2) : repli (`fallback_check`), rapprochement de la
 * veille (`reconciliation`), veille des versions REP (`rep_watch_observe`, `rep_watch_manual`).
 * Les services s'exécutent sous le contexte système de M6 (piste d'audit au nom de M6), comme le
 * processeur des transmissions ; la logique reste dans l'API.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { auditSystemContext } from '@biovigil/audit';
import { BiovigilError, type ApiRouteDef } from '@biovigil/contracts';
import { RequireAccess } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M6_TOKENS } from '../common/tokens.js';
import type { OutageService } from '../outages/outage.service.js';
import type { ReconciliationService } from '../reconciliation/reconciliation.service.js';
import type { RepWatchService } from '../watch/rep-watch.service.js';

/** Tâches exposées au travailleur. */
export const M6_JOBS = [
  'fallback_check',
  'reconciliation',
  'rep_watch_observe',
  'rep_watch_manual',
] as const;

const jobParams = z.object({ job: z.enum(M6_JOBS) }).strict();
const observeBody = z
  .object({
    template: z.enum(['co', 'rt', 'pi']),
    version: z.string().trim().min(1).max(32),
    sourceSha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .strict();
const manualBody = z
  .object({ reason: z.enum(['fetch_disabled', 'fetch_failed', 'unparsed']) })
  .strict();

/** Résultat d'une tâche (comptes et identifiants seulement, aucune PII). */
export const m6JobRunResultSchema = z
  .object({ job: z.enum(M6_JOBS), result: z.record(z.string(), z.unknown()) })
  .strict();

/** Route de l'OpenAPI (ajoutée aux routes de M6 au montage). */
export const M6_JOB_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm6',
    method: 'post',
    path: '/api/v1/m6/jobs/{job}/run',
    operationId: 'm6RunJob',
    summary: 'Exécuter une tâche de fond de M6 (compte de service du travailleur)',
    access: 'service_account',
    responses: [{ status: 200, description: 'Succès', schema: m6JobRunResultSchema }],
    tags: ['jobs'],
  },
];

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw ?? {});
  if (!r.success) {
    throw new BiovigilError('VALIDATION', 'errors.validation', {
      issues: r.error.issues.map((i) => ({ path: i.path.join('.'), code: i.code })),
    });
  }
  return r.data;
}

/** Tâches de fond de M6. */
@Controller('api/v1/m6')
export class M6JobsController {
  constructor(
    @Inject(M6_TOKENS.outages) private readonly outages: OutageService,
    @Inject(M6_TOKENS.reconciliation) private readonly reconciliation: ReconciliationService,
    @Inject(M6_TOKENS.repWatch) private readonly repWatch: RepWatchService,
  ) {}

  @Post('jobs/:job/run')
  @HttpCode(200)
  @RequireAccess('service_account')
  async run(@Param() params: unknown, @Body() body: unknown) {
    const { job } = parse(jobParams, params);
    const ctx = auditSystemContext('m6');
    let result: Record<string, unknown>;
    switch (job) {
      case 'fallback_check':
        result = { taskIds: await this.outages.checkThreatened(ctx) };
        break;
      case 'reconciliation': {
        const r = await this.reconciliation.run(ctx);
        result = { id: r.id, anomalies: r.anomalies.length };
        break;
      }
      case 'rep_watch_observe':
        result = { ...(await this.repWatch.observe(ctx, parse(observeBody, body))) };
        break;
      case 'rep_watch_manual':
        result = {
          taskId: await this.repWatch.manualCheckTask(ctx, parse(manualBody, body).reason),
        };
        break;
    }
    return m6JobRunResultSchema.parse({ job, result });
  }
}
