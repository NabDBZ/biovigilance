/**
 * Tâches de fond de M6 dans le travailleur (registre `WORKER_MODULES`) : repli (toutes les 5 min,
 * `M6_FALLBACK_SWITCH`), rapprochement de la veille (à partir de 06 h HE, `M6_RECONCILIATION_DAILY`)
 * et veille des versions REP (chaque lundi HE, `M6_REP_VERSION_WATCH`). La logique vit dans l'API
 * de M6 : le travailleur appelle `POST /api/v1/m6/jobs/:job/run` sous le compte de service
 * `svc_m6_submissions` (ports étroits de `../m6/*`).
 *
 * Veille REP : **aucune lecture réseau par défaut** (ni adresse ni lecteur fournis) ; la passe du
 * lundi crée seulement la tâche de vérification manuelle. La file d'envoi des transmissions reste
 * dans l'API (processeur en processus).
 *
 * Configuration : `M6_INTERNAL_API_URL` et `M6_WORKER_SERVICE_TOKEN` (absents : module non
 * démarré).
 *
 * @packageDocumentation
 */
import { fallbackJob } from '../m6/fallback/index.js';
import { reconcileJob } from '../m6/reconcile/index.js';
import { M6JobScheduler } from '../m6/scheduler.js';
import { repWatchJob } from '../m6/watch/index.js';
import type { WorkerModuleFactory } from './index.js';

/** Client des tâches de fond de M6 (`POST /api/v1/m6/jobs/:job/run`). */
export class M6JobsClient {
  constructor(
    private readonly opts: {
      baseUrl: string;
      token: string;
      fetch?: typeof globalThis.fetch;
    },
  ) {}

  async run(job: string, body?: unknown): Promise<Record<string, unknown>> {
    const doFetch = this.opts.fetch ?? globalThis.fetch;
    const res = await doFetch(`${this.opts.baseUrl.replace(/\/$/, '')}/api/v1/m6/jobs/${job}/run`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.opts.token}`,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`m6 ${job} : HTTP ${res.status}`);
    const json = (await res.json()) as { result?: Record<string, unknown> };
    return json.result ?? {};
  }
}

/** Fabrique des tâches de fond de M6. */
export const m6WorkerModule: WorkerModuleFactory = (ctx) => {
  const baseUrl = ctx.env['M6_INTERNAL_API_URL'];
  const token = ctx.env['M6_WORKER_SERVICE_TOKEN'];
  if (!baseUrl || !token) return undefined;
  const client = new M6JobsClient({ baseUrl, token });
  const onError = ctx.onError;
  const scheduler = new M6JobScheduler(
    [
      fallbackJob({
        checkThreatened: async () =>
          ((await client.run('fallback_check')).taskIds as string[] | undefined) ?? [],
      }),
      reconcileJob({
        run: async () => {
          const r = await client.run('reconciliation');
          return { id: String(r.id ?? ''), anomalies: [] };
        },
      }),
      repWatchJob({
        port: {
          observe: async (input) =>
            (await client.run('rep_watch_observe', input)) as {
              recorded: boolean;
              changed: boolean;
            },
          manualTask: async (reason) => {
            await client.run('rep_watch_manual', { reason });
          },
        },
        // Aucune lecture réseau tant que le flag n'est pas approuvé et qu'aucune adresse n'est fixée.
        fetchEnabled: async () => false,
      }),
    ],
    onError ? { onError: (error) => onError(error) } : {},
  );
  return {
    name: 'm6',
    async start() {
      scheduler.start();
    },
    async close() {
      scheduler.close();
    },
  };
};
