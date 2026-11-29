/**
 * Piste d'audit réelle du travailleur (M0-17/19) : `PostgresAuditService` sur la base (chaîne de
 * hachage, PII des valeurs chiffrées en enveloppe), stockage WORM des ancrages (`PrismaObjectStore`,
 * pilote local en développement) et bus à outbox ; tâches planifiées `AUDIT_JOBS` (ancrage horaire,
 * vérification complète quotidienne à 02:00 HE) dans une file BullMQ.
 *
 * Le travailleur ne lit pas la piste pour un humain : son autorisation refuse toute consultation
 * (les tâches utilisent le contexte système de `@biovigil/audit`).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import {
  BiovigilError,
  type AuthzService,
  type EntityTypeDef,
  type EventBus,
  type UUID,
} from '@biovigil/contracts';
import {
  AUDIT_JOBS,
  PostgresAuditService,
  StaticEntityTypeRegistry,
  auditSystemContext,
  type AuditJobDef,
} from '@biovigil/audit';
import { DEADLINE_ENTITY_TYPES } from '@biovigil/deadlines';
import {
  PrismaObjectStore,
  STORED_FILE_ENTITY_TYPE,
  type ObjectBackend,
} from '@biovigil/documents/storage';
import {
  EnvelopeEncryption,
  EnvelopePiiJsonSealer,
  SqlDataKeyStore,
  type KeyProvider,
} from '@biovigil/security';

/**
 * Types d'entités audités par le travailleur : échéances (manquements, rappels, escalades) et
 * fichiers WORM des ancrages (mêmes définitions que le manifeste de M0 de l'API).
 */
export const WORKER_ENTITY_TYPES: readonly EntityTypeDef[] = [
  ...DEADLINE_ENTITY_TYPES,
  {
    module: 'm0',
    type: STORED_FILE_ENTITY_TYPE,
    labelKey: `entities.m0.${STORED_FILE_ENTITY_TYPE}`,
    regulated: true,
    piiPaths: [],
    retentionClass: 'CORE_FILES',
    urlPath: (id: UUID) => `/files/${id}`,
    searchable: false,
  },
];

/** Autorisation du travailleur : aucune consultation humaine de la piste. */
const workerAuthz: AuthzService = {
  can: async () => false,
  assert: async (_ctx, permission) => {
    throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission });
  },
  listAuthorizedUsers: async () => [],
};

/** Options de l'audit du travailleur. */
export interface WorkerAuditOptions {
  prisma: PrismaClient;
  bus: EventBus;
  keyProvider: KeyProvider;
  objectBackend: ObjectBackend;
  entityTypes?: readonly EntityTypeDef[];
  now?: () => Date;
}

/** Audit et stockage du travailleur. */
export interface WorkerAudit {
  audit: PostgresAuditService;
  store: PrismaObjectStore;
}

/** Construit l'audit réel du travailleur. */
export function createWorkerAudit(opts: WorkerAuditOptions): WorkerAudit {
  const holder: { audit?: PostgresAuditService } = {};
  const store = new PrismaObjectStore({
    prisma: opts.prisma,
    backend: opts.objectBackend,
    // Dépendance circulaire stockage ↔ audit : délégation tardive.
    audit: {
      record: (ctx, input) => (holder.audit as PostgresAuditService).record(ctx, input),
      query: (ctx, filter, page) => (holder.audit as PostgresAuditService).query(ctx, filter, page),
      history: (ctx, entity) => (holder.audit as PostgresAuditService).history(ctx, entity),
      verifyChain: (range) => (holder.audit as PostgresAuditService).verifyChain(range),
      exportForInspection: (ctx, filter, format) =>
        (holder.audit as PostgresAuditService).exportForInspection(ctx, filter, format),
    },
    ...(opts.now ? { now: opts.now } : {}),
  });
  const encryption = new EnvelopeEncryption({
    keys: opts.keyProvider,
    store: new SqlDataKeyStore(opts.prisma),
  });
  holder.audit = new PostgresAuditService({
    db: opts.prisma,
    authz: workerAuthz,
    entityTypes: new StaticEntityTypeRegistry(opts.entityTypes ?? WORKER_ENTITY_TYPES),
    sealer: new EnvelopePiiJsonSealer(encryption),
    storage: store,
    events: opts.bus,
    systemContext: () => auditSystemContext('worker'),
    ...(opts.now ? { now: opts.now } : {}),
  });
  return { audit: holder.audit, store };
}

/** File des tâches de l'audit. */
export const AUDIT_QUEUE = 'biovigil-audit';

/** Service visé par les tâches (`PostgresAuditService`). */
export type AuditJobTarget = Pick<PostgresAuditService, 'anchorHead' | 'verifyAndReport'>;

/** Options du lanceur des tâches de l'audit. */
export interface AuditJobsRunnerOptions {
  service: AuditJobTarget;
  connection: ConnectionOptions;
  queueName?: string;
  jobs?: readonly AuditJobDef<unknown>[];
  onRun?: (job: string, result: unknown) => void;
  onError?: (error: unknown) => void;
}

/** Tâches planifiées de l'audit (cron en heure de l'Est) + consommateur. */
export class AuditJobsRunner {
  readonly queue: Queue;
  readonly jobs: readonly AuditJobDef<unknown>[];
  private worker?: Worker;

  constructor(private readonly opts: AuditJobsRunnerOptions) {
    this.jobs = opts.jobs ?? (AUDIT_JOBS as readonly AuditJobDef<unknown>[]);
    this.queue = new Queue(opts.queueName ?? AUDIT_QUEUE, { connection: opts.connection });
    this.queue.on('error', (error) => opts.onError?.(error));
  }

  /** Exécute une tâche par son nom (consommateur, et exécution immédiate en exploitation). */
  async run(name: string): Promise<unknown> {
    const def = this.jobs.find((j) => j.name === name);
    if (!def) throw new BiovigilError('NOT_FOUND', 'errors.audit.unknown_job', { job: name });
    const result = await def.run(this.opts.service as PostgresAuditService);
    this.opts.onRun?.(name, result);
    return result;
  }

  /** Enregistre les tâches répétées et démarre le consommateur. */
  async start(): Promise<void> {
    for (const job of this.jobs) {
      await this.queue.upsertJobScheduler(
        job.name,
        { pattern: job.cron, tz: job.timezone },
        { name: job.name, opts: { removeOnComplete: 100, removeOnFail: 100 } },
      );
    }
    this.worker = new Worker(this.queue.name, async (job) => this.run(job.name), {
      connection: this.opts.connection,
      concurrency: 1,
    });
    this.worker.on('failed', (_job, error) => this.opts.onError?.(error));
    this.worker.on('error', (error) => this.opts.onError?.(error));
    await this.worker.waitUntilReady();
  }

  /** Arrête le consommateur (attend la tâche en cours) et ferme la file. */
  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
