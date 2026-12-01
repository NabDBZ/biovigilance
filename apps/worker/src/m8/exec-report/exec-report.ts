/**
 * Commande du rapport mensuel à la direction (lot M8-10, travailleur) : le 1er de chaque mois, le
 * travailleur demande à l'API de M8 de générer le brouillon du mois précédent
 * (`POST /api/v1/m8/exec-reports/:month/generate`, permission technique `m8.job.run` du compte de
 * service). Le code métier vit dans l'API (décision AM du 2026-11-29) : le travailleur ordonnance.
 * Un rapport déjà généré (409) n'est pas une erreur (idempotence de la commande).
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';

/** Cron par défaut : le 1er du mois à 06 h 00, heure de l'Est. */
export const M8_EXEC_REPORT_CRON_DEFAULT = '0 6 1 * *';

/** Mois (`AAAA-MM`) précédant l'instant donné, en heure de l'Est. */
export function previousMonthOf(now: Date): string {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** Résultat d'une commande. */
export interface ExecReportCommandResult {
  month: string;
  status: 'generated' | 'exists';
}

/** Erreur d'appel de l'API (statut seulement, jamais le contenu). */
export class ExecReportCommandError extends Error {
  constructor(readonly status: number) {
    super(`m8_exec_report_command_${status}`);
  }
}

/** Client de la commande. */
export class ExecReportClient {
  constructor(private readonly opts: { baseUrl: string; token: string; fetch?: typeof fetch }) {}

  async generate(month: string): Promise<ExecReportCommandResult> {
    const doFetch = this.opts.fetch ?? fetch;
    const res = await doFetch(`${this.opts.baseUrl}/api/v1/m8/exec-reports/${month}/generate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.opts.token}`, accept: 'application/json' },
    });
    if (res.status === 409) return { month, status: 'exists' };
    if (!res.ok) throw new ExecReportCommandError(res.status);
    return { month, status: 'generated' };
  }
}

/** Options de la file. */
export interface M8ExecReportQueueOptions {
  queueName: string;
  cron?: string;
  connection: ConnectionOptions;
  client: Pick<ExecReportClient, 'generate'>;
  now?: () => Date;
  onError?: (e: unknown) => void;
}

/** File répétée mensuelle. */
export class M8ExecReportQueue {
  readonly queue: Queue;
  private worker?: Worker;

  constructor(private readonly opts: M8ExecReportQueueOptions) {
    this.queue = new Queue(opts.queueName, { connection: opts.connection });
    this.queue.on('error', (e) => opts.onError?.(e));
  }

  /** Une passe : génère le rapport du mois précédent. */
  async runOnce(): Promise<ExecReportCommandResult> {
    return this.opts.client.generate(previousMonthOf(this.opts.now?.() ?? new Date()));
  }

  async start(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'm8-exec-report',
      { pattern: this.opts.cron ?? M8_EXEC_REPORT_CRON_DEFAULT, tz: 'America/Toronto' },
      { name: 'generate', opts: { removeOnComplete: 100, removeOnFail: 100 } },
    );
    this.worker = new Worker(this.queue.name, async () => this.runOnce(), {
      connection: this.opts.connection,
      concurrency: 1,
    });
    this.worker.on('failed', (_job, e) => this.opts.onError?.(e));
    this.worker.on('error', (e) => this.opts.onError?.(e));
    await this.worker.waitUntilReady();
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
