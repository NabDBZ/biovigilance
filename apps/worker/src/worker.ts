/**
 * Assemblage du travailleur de BioVigil : bus (relais de l'outbox + répartiteur), cycles des
 * échéances (manquements, rappels, escalades) et notifications (pont des rappels et escalades,
 * envoi des courriels en file, résumé quotidien).
 *
 * **Audit** : `main.ts` branche la piste réelle de `@biovigil/audit` (`PostgresAuditService`,
 * `m0-core/audit`) sur le bus du travailleur et enregistre les tâches `AUDIT_JOBS` (ancrage
 * horaire, vérification quotidienne). Sans audit configuré (production sans coffre de clés,
 * KEK locales absentes), {@link UnavailableAuditService} refuse toute écriture auditée : aucun
 * manquement, rappel ou escalade n'est enregistré sans audit (`CLAUDE.md` §2).
 *
 * **Rendus PDF/A** : la file reste en processus dans l'API (`InProcessRenditionQueue`) ; la
 * déplacer ici demande le dépôt documentaire, le cycle de vie et le moteur dans le travailleur et
 * une file partagée (à faire).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  type AuditService,
  type BiovigilModuleManifest,
  type Clock,
  type EventBus,
} from '@biovigil/contracts';
import { connectionFromUrl, type EventsRuntime } from '@biovigil/events';
import type { DeadlineAlertDispatcher, TickReport } from '@biovigil/deadlines';
import { CORE_NOTIFICATION_TEMPLATES, type EmailTransport } from '@biovigil/notifications';
import { createDeadlinesWorker, type DeadlinesWorker } from './m0-core/deadlines/index.js';
import { MODULE_MANIFESTS, m0WorkerManifest } from './m0-core/manifest.js';
import { workerModules } from './modules/index.js';
import { AuditJobsRunner, type AuditJobTarget } from './m0-core/audit/index.js';
import {
  createNotificationsWorker,
  type NotificationsWorker,
} from './m0-core/notifications/index.js';
import { createOutbox } from './m0-core/outbox/index.js';

/** Audit non configuré : refuse toute écriture (aucune écriture réglementée sans audit). */
export class UnavailableAuditService implements AuditService {
  private fail(): never {
    throw new BiovigilError('INVALID_STATE', 'errors.audit.not_configured');
  }
  async record(): Promise<never> {
    this.fail();
  }
  async query(): Promise<never> {
    this.fail();
  }
  async history(): Promise<never> {
    this.fail();
  }
  async verifyChain(): Promise<never> {
    this.fail();
  }
  async exportForInspection(): Promise<never> {
    this.fail();
  }
}

/** Options du travailleur. */
export interface WorkerOptions {
  prisma: PrismaClient;
  redisUrl: string;
  audit?: AuditService;
  /**
   * Audit construit sur le bus du travailleur (audit réel : le bus publie les résultats de
   * vérification par l'outbox) ; `jobs` reçoit les tâches `AUDIT_JOBS`. Ignoré si `audit` est fourni.
   */
  platform?: (bus: EventBus) => { audit: AuditService; jobs?: AuditJobTarget };
  clock?: Clock;
  /** Manifestes supplémentaires (modules chargés). */
  manifests?: readonly BiovigilModuleManifest[];
  /** Répartiteur des alertes d'échéance (défaut : notifications de M0). */
  dispatcher?: DeadlineAlertDispatcher;
  /** Adaptateur courriel (défaut : désactivé, QO-52). */
  emailTransport?: EmailTransport;
  /** URL de base de l'interface web (lien des courriels). */
  webBaseUrl?: string;
  /** Préfixe des noms de files (tests). */
  queuePrefix?: string;
  tickEveryMs?: number;
  emailEveryMs?: number;
  outboxPollIntervalMs?: number;
  onTick?: (report: TickReport) => void;
  /** Erreurs (codes et identifiants seulement : jamais de PII). */
  onError?: (error: unknown) => void;
}

/** Travailleur assemblé. */
export interface Worker {
  events: EventsRuntime;
  deadlines: DeadlinesWorker;
  notifications: NotificationsWorker;
  /** Tâches planifiées de l'audit (absentes sans audit réel). */
  auditJobs?: AuditJobsRunner;
  /** Audit utilisé (réel, fourni, ou indisponible). */
  audit: AuditService;
  start(): Promise<void>;
  close(): Promise<void>;
}

/** Assemble le travailleur (non démarré). */
export function createWorker(opts: WorkerOptions): Worker {
  const manifests = [
    m0WorkerManifest([...CORE_NOTIFICATION_TEMPLATES]),
    ...MODULE_MANIFESTS,
    ...(opts.manifests ?? []),
  ];
  const prefix = opts.queuePrefix ?? 'biovigil';
  // Files répétées : file d'attente hors ligne active (démarrage avant la connexion Redis).
  const connection = { ...connectionFromUrl(opts.redisUrl), enableOfflineQueue: true };
  const events = createOutbox({
    prisma: opts.prisma,
    manifests,
    redisUrl: opts.redisUrl,
    ...(opts.queuePrefix
      ? { queueName: `${prefix}-events`, deadLetterQueueName: `${prefix}-events-dlq` }
      : {}),
    ...(opts.outboxPollIntervalMs ? { pollIntervalMs: opts.outboxPollIntervalMs } : {}),
  });
  const notifications = createNotificationsWorker({
    prisma: opts.prisma,
    connection,
    manifests,
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.emailTransport ? { transport: opts.emailTransport } : {}),
    ...(opts.webBaseUrl ? { webBaseUrl: opts.webBaseUrl } : {}),
    ...(opts.queuePrefix ? { queueName: `${prefix}-notifications` } : {}),
    ...(opts.emailEveryMs ? { everyMs: opts.emailEveryMs } : {}),
    ...(opts.onError ? { onError: opts.onError } : {}),
  });
  const platform = opts.audit ? undefined : opts.platform?.(events.bus);
  const audit = opts.audit ?? platform?.audit ?? new UnavailableAuditService();
  const auditJobs = platform?.jobs
    ? new AuditJobsRunner({
        service: platform.jobs,
        connection,
        ...(opts.queuePrefix ? { queueName: `${prefix}-audit` } : {}),
        ...(opts.onError ? { onError: opts.onError } : {}),
      })
    : undefined;
  const deadlines = createDeadlinesWorker({
    prisma: opts.prisma,
    bus: events.bus,
    audit,
    connection,
    dispatcher: opts.dispatcher ?? notifications.deadlineDispatcher,
    ...(opts.clock ? { clock: opts.clock } : {}),
    ...(opts.queuePrefix ? { queueName: `${prefix}-deadlines` } : {}),
    ...(opts.tickEveryMs ? { everyMs: opts.tickEveryMs } : {}),
    ...(opts.onTick ? { onTick: opts.onTick } : {}),
    ...(opts.onError ? { onError: opts.onError } : {}),
  });
  // Tâches de fond des modules métier (registre `apps/worker/src/modules`).
  const modules = workerModules({
    prisma: opts.prisma,
    bus: events.bus,
    audit,
    connection,
    queuePrefix: prefix,
    env: process.env,
    ...(opts.onError ? { onError: opts.onError } : {}),
  });
  let started = false;
  return {
    events,
    deadlines,
    notifications,
    ...(auditJobs ? { auditJobs } : {}),
    audit,
    async start() {
      if (started) return;
      started = true;
      events.start();
      await deadlines.runner.start();
      await notifications.runner.start();
      await auditJobs?.start();
      for (const m of modules) await m.start();
    },
    async close() {
      for (const m of [...modules].reverse()) await m.close();
      await deadlines.runner.close();
      await notifications.runner.close();
      await auditJobs?.close();
      await events.close();
    },
  };
}
