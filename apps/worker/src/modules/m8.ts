/**
 * Tâches de fond de M8 dans le travailleur (registre `WORKER_MODULES`) :
 *
 * - lecture planifiée des API d'agrégats (`m8-pull`, `m8.pull.cron`, défaut 02 h 00 HE) : journal
 *   `m8_aggregate_pull` et faits `m8_fact_daily` (M8-05) ;
 * - commande du rapport mensuel à la direction (`m8-exec-report`, le 1er du mois à 06 h 00 HE) :
 *   appelle `POST /api/v1/m8/exec-reports/:month/generate` de l'API (M8-10).
 *
 * M8 est en lecture seule : le travailleur ne lit jamais la base d'un autre module. Configuration :
 * `M8_INTERNAL_API_URL` et `M8_WORKER_SERVICE_TOKEN` (absents : module non démarré) ;
 * `M8_PULL_CRON`, `M8_EXEC_REPORT_CRON` (facultatifs).
 *
 * @packageDocumentation
 */
import { HttpAggregateSource } from '../m8/pull/client.js';
import { PullService } from '../m8/pull/pull.service.js';
import { M8PullQueue } from '../m8/pull/schedule.js';
import { PrismaPullStore } from '../m8/pull/store.js';
import { ExecReportClient, M8ExecReportQueue } from '../m8/exec-report/exec-report.js';
import type { WorkerModuleFactory } from './index.js';

/** Fabrique des tâches de fond de M8. */
export const m8WorkerModule: WorkerModuleFactory = (ctx) => {
  const baseUrl = ctx.env['M8_INTERNAL_API_URL'];
  const token = ctx.env['M8_WORKER_SERVICE_TOKEN'];
  if (!baseUrl || !token) return undefined;
  const prefixed = (name: string) => (ctx.queuePrefix ? `${ctx.queuePrefix}-${name}` : name);
  const onError = ctx.onError;
  const pullCron = ctx.env['M8_PULL_CRON'];
  const reportCron = ctx.env['M8_EXEC_REPORT_CRON'];
  const pull = new M8PullQueue({
    queueName: prefixed('m8-pull'),
    ...(pullCron ? { cron: pullCron } : {}),
    connection: ctx.connection,
    service: new PullService(
      new HttpAggregateSource({ baseUrl, token }),
      new PrismaPullStore(ctx.prisma),
    ),
    ...(onError ? { onError } : {}),
  });
  const report = new M8ExecReportQueue({
    queueName: prefixed('m8-exec-report'),
    ...(reportCron ? { cron: reportCron } : {}),
    connection: ctx.connection,
    client: new ExecReportClient({ baseUrl, token }),
    ...(onError ? { onError } : {}),
  });
  return {
    name: 'm8',
    async start() {
      await pull.start();
      await report.start();
    },
    async close() {
      await report.close();
      await pull.close();
    },
  };
};
