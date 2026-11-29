/**
 * Exécution d'une source par le travailleur (lot M5-07, spec §11.2) : lecture de la source et de
 * l'état précédent, moteur commun ({@link runConnector} : 3 essais, tout ou rien), puis commande
 * `apply_run` vers l'API de M5 (écriture transactionnelle et auditée côté API).
 *
 * File BullMQ `m5-ingestion` : **une seule exécution à la fois** (concurrence 1, donc une seule
 * par source) ; une tâche répétée par source **active** selon son `pollCron` (heure de l'Est).
 * Les sources sont **désactivées par défaut** (QO-57) : aucune tâche planifiée, aucun appel
 * réseau ; le client HTTP par défaut est {@link DisabledHttpClient}.
 *
 * @packageDocumentation
 */
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { connectorFor } from '../catalog.js';
import {
  M5_INGESTION_QUEUE,
  m5QueueName,
  type M5CommandSink,
  type M5ApplyRunCommand,
} from './commands.js';
import { runConnector, type RunResult } from './runner.js';
import type { M5SourceRepository, RawStore } from './sources.js';
import { DisabledHttpClient, type GuardedHttpClient, type SourceCode } from './types.js';

/** Tâche de la file `m5-ingestion`. */
export interface M5IngestionJob {
  sourceCode: string;
  trigger: 'schedule' | 'manual' | 'upload' | 'backfill';
  runId?: string;
  /** Mode dégradé : fichier téléversé (base64) et utilisateur. */
  upload?: { base64: string; filename: string; actorUserId: string };
}

/** Dépendances de l'exécution. */
export interface M5IngestionDeps {
  sources: M5SourceRepository;
  rawStore: RawStore;
  sink: M5CommandSink;
  /** Client HTTP protégé (défaut : aucun appel réseau). */
  http?: GuardedHttpClient;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: { info(msg: string, meta?: Record<string, unknown>): void };
  /** Secrets des sources (compte de service S10), jamais journalisés. */
  secret?: (name: string) => string | undefined;
}

/** Exécute une tâche d'ingestion et transmet le résultat à l'API. */
export async function processIngestionJob(
  job: M5IngestionJob,
  deps: M5IngestionDeps,
): Promise<M5ApplyRunCommand | undefined> {
  const source = await deps.sources.get(job.sourceCode);
  const connector = source ? connectorFor(source.connectorKey) : undefined;
  if (!source || !connector) {
    deps.log?.info('m5.ingestion.unknown_source', { sourceCode: job.sourceCode });
    return undefined;
  }
  const previous = await deps.sources.lastState(source.id);
  const runId = job.runId ?? `${job.sourceCode}-${(deps.now ?? (() => new Date()))().getTime()}`;
  const controller = new AbortController();
  const result: RunResult = await runConnector(
    connector,
    {
      sourceCode: source.code as SourceCode,
      runId,
      config: source.config,
      http: deps.http ?? new DisabledHttpClient(),
      storeRaw: (name, body, mime) =>
        deps.rawStore.put(`m5/raw/${source.code}/${runId}/${name}`, body, mime),
      log: deps.log ?? { info: () => undefined },
      signal: controller.signal,
      ...(deps.secret ? { secret: deps.secret } : {}),
    },
    {
      enabled: source.enabled,
      trigger: job.trigger,
      previous: (key) => previous[key],
      previousKeys: () => Object.keys(previous),
      ...(deps.sleep ? { sleep: deps.sleep } : {}),
      ...(job.upload
        ? {
            upload: {
              file: new Uint8Array(Buffer.from(job.upload.base64, 'base64')),
              filename: job.upload.filename,
            },
          }
        : {}),
    },
  );
  const ok = result.status === 'success' || result.status === 'manual';
  const state = ok
    ? connector.snapshot
      ? (result.state ?? {})
      : { ...previous, ...(result.state ?? {}) }
    : undefined;
  // L'état voyage comme curseur, pas dans le résultat.
  const { state: _state, ...rest } = result;
  const command: M5ApplyRunCommand = {
    kind: 'apply_run',
    sourceCode: source.code,
    ...(job.runId ? { runId: job.runId } : {}),
    ...(job.upload ? { actorUserId: job.upload.actorUserId } : {}),
    result: rest,
    ...(state ? { cursor: { state } } : {}),
  };
  if (result.status !== 'skipped_disabled') await deps.sink.send(command);
  return command;
}

/** Options de la file d'ingestion. */
export interface M5IngestionRunnerOptions extends M5IngestionDeps {
  connection: ConnectionOptions;
  queuePrefix: string;
  onError?: (error: unknown) => void;
}

/** File `m5-ingestion` et ses tâches répétées (sources actives seulement). */
export class M5IngestionRunner {
  readonly queueName: string;
  private queue?: Queue<M5IngestionJob>;
  private worker?: Worker<M5IngestionJob>;

  constructor(private readonly opts: M5IngestionRunnerOptions) {
    this.queueName = m5QueueName(opts.queuePrefix, M5_INGESTION_QUEUE);
  }

  async start(): Promise<void> {
    this.queue = new Queue<M5IngestionJob>(this.queueName, { connection: this.opts.connection });
    this.worker = new Worker<M5IngestionJob>(
      this.queueName,
      async (job) => {
        await processIngestionJob(job.data, this.opts);
      },
      { connection: this.opts.connection, concurrency: 1 },
    );
    this.worker.on('error', (e) => this.opts.onError?.(e));
    this.worker.on('failed', (_job, e) => this.opts.onError?.(e));
    await this.syncSchedules();
  }

  /** Une tâche répétée par source active (aucune par défaut, QO-57). */
  async syncSchedules(): Promise<string[]> {
    const q = this.queue;
    if (!q) return [];
    const enabled = await this.opts.sources.listEnabled();
    const wanted = new Set(enabled.map((s) => `m5-source-${s.code}`));
    for (const s of await q.getJobSchedulers()) {
      if (s.key && !wanted.has(s.key)) await q.removeJobScheduler(s.key);
    }
    for (const s of enabled) {
      await q.upsertJobScheduler(
        `m5-source-${s.code}`,
        { pattern: s.pollCron, tz: 'America/Toronto' },
        { name: 'ingest', data: { sourceCode: s.code, trigger: 'schedule' } },
      );
    }
    return [...wanted];
  }

  /** Met en file une exécution (manuelle ou téléversement). */
  async enqueue(job: M5IngestionJob): Promise<void> {
    await this.queue?.add('ingest', job, { removeOnComplete: 100, removeOnFail: 500 });
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
