/**
 * Pont « échéances → notifications » : répartiteur des rappels et escalades du travailleur
 * d'échéances (`DeadlineAlertDispatcher`), qui notifie les destinataires **dans la transaction**
 * du rappel (gabarits `core.deadline_reminder` et `core.deadline_escalated`).
 *
 * Pourquoi pas un abonnement au bus : les rappels et escalades sont émis par M0 lui-même ; le
 * bus refuse qu'un module s'abonne à ses propres événements et M0 n'est abonné à aucun
 * événement métier (04 §3.2, règle 5). L'abonnement est donc déclaré dans le manifeste M0 sous
 * la forme de ses gabarits de notification, et branché en processus par `apps/worker`.
 *
 * Paramètres sûrs seulement : la règle par la clé i18n de son titre (repli
 * `core.notifications.rule_untitled` si le module n'a pas encore fourni la clé), l'échéance et
 * le niveau d'escalade.
 *
 * @packageDocumentation
 */
import { hasMessage } from '@biovigil/i18n';
import type { RequestContext, TxClient, UUID } from '@biovigil/contracts';
import type { DeadlineAlert, DeadlineAlertDispatcher } from '@biovigil/deadlines';
import type { NotificationParams } from './render.js';
import type { PrismaNotificationService } from './service.js';
import { CORE_DEADLINE_ESCALATED, CORE_DEADLINE_REMINDER } from './templates.js';

/** Clé de repli quand le titre de la règle n'existe pas encore en FR et en EN. */
export const UNTITLED_RULE_KEY = 'core.notifications.rule_untitled';

/** Clé i18n sûre du titre d'une règle. */
export function ruleTitleKey(titleKey: string): string {
  return /^[a-z0-9_.]+$/.test(titleKey) && hasMessage('fr', titleKey) && hasMessage('en', titleKey)
    ? titleKey
    : UNTITLED_RULE_KEY;
}

/** Répartiteur des alertes d'échéance par notifications. */
export class NotificationDeadlineDispatcher implements DeadlineAlertDispatcher {
  constructor(private readonly notifications: PrismaNotificationService) {}

  async dispatch(
    ctx: RequestContext & { tx: TxClient },
    alert: DeadlineAlert,
  ): Promise<{ recipientUserIds: UUID[] }> {
    const rule = { kind: 'enum' as const, value: ruleTitleKey(alert.deadline.titleKey) };
    const dueAt = { kind: 'date' as const, value: new Date(alert.dueAt).toISOString() };
    const input: { template: string; params: NotificationParams } =
      alert.kind === 'reminder'
        ? { template: CORE_DEADLINE_REMINDER.code, params: { rule, dueAt } }
        : {
            template: CORE_DEADLINE_ESCALATED.code,
            params: { rule, dueAt, level: { kind: 'count' as const, value: alert.level ?? 1 } },
          };
    const { recipientUserIds } = await this.notifications.notifyResolved(
      ctx.tx as unknown as Parameters<PrismaNotificationService['notifyResolved']>[0],
      { ...input, to: alert.to, entity: alert.deadline.entity },
    );
    return { recipientUserIds };
  }
}
