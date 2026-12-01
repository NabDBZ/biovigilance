/**
 * Notifications du travailleur (M0-47) : service de notifications, pont des rappels et
 * escalades d'échéances (notifications créées dans la transaction du rappel), envoi des
 * courriels en file et résumé quotidien (tâches BullMQ). Le canal courriel reste inactif tant
 * que `notifications.email_enabled` n'est pas approuvé (QO-52) ; l'adaptateur par défaut est
 * `DisabledEmailTransport` (Graph ou SMTP à brancher quand QO-52 sera tranchée).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { ConnectionOptions } from 'bullmq';
import type { BiovigilModuleManifest, Clock } from '@biovigil/contracts';
import {
  DisabledEmailTransport,
  EmailDispatcher,
  NotificationDeadlineDispatcher,
  NotificationRunner,
  NotificationTemplateRegistry,
  PrismaNotificationService,
  type EmailDispatchReport,
  type EmailTransport,
} from '@biovigil/notifications';

/** Options des notifications du travailleur. */
export interface NotificationsWorkerOptions {
  prisma: PrismaClient;
  connection: ConnectionOptions;
  manifests: readonly BiovigilModuleManifest[];
  clock?: Clock;
  transport?: EmailTransport;
  webBaseUrl?: string;
  queueName?: string;
  everyMs?: number;
  onReport?: (job: string, report: EmailDispatchReport) => void;
  onError?: (error: unknown) => void;
}

/** Notifications assemblées. */
export interface NotificationsWorker {
  templates: NotificationTemplateRegistry;
  service: PrismaNotificationService;
  /** Répartiteur des alertes d'échéance (à passer au cycle des échéances). */
  deadlineDispatcher: NotificationDeadlineDispatcher;
  email: EmailDispatcher;
  runner: NotificationRunner;
}

/** Crée les notifications du travailleur (non démarrées). */
export function createNotificationsWorker(opts: NotificationsWorkerOptions): NotificationsWorker {
  const templates = new NotificationTemplateRegistry(opts.manifests);
  const service = new PrismaNotificationService({
    prisma: opts.prisma,
    templates,
    ...(opts.clock ? { clock: opts.clock } : {}),
  });
  const email = new EmailDispatcher({
    prisma: opts.prisma,
    templates,
    transport: opts.transport ?? new DisabledEmailTransport(),
    ...(opts.webBaseUrl ? { webBaseUrl: opts.webBaseUrl } : {}),
    ...(opts.clock ? { clock: opts.clock } : {}),
  });
  const runner = new NotificationRunner({
    dispatcher: email,
    connection: opts.connection,
    ...(opts.queueName ? { queueName: opts.queueName } : {}),
    ...(opts.everyMs ? { everyMs: opts.everyMs } : {}),
    ...(opts.onReport ? { onReport: opts.onReport } : {}),
    ...(opts.onError ? { onError: opts.onError } : {}),
  });
  return {
    templates,
    service,
    deadlineDispatcher: new NotificationDeadlineDispatcher(service),
    email,
    runner,
  };
}
