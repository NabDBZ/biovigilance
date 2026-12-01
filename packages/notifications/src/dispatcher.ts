/**
 * Envoi des notifications courriel « en file » (`channel = email`, `status = queued`) :
 * immédiat selon la préférence, ou regroupé dans le **résumé quotidien** (`digest = daily`).
 *
 * Rien n'est envoyé tant que `notifications.email_enabled` n'est pas approuvé (QO-52). Le
 * courriel contient le texte rendu du gabarit dans la langue du destinataire et un lien vers la
 * boîte de réception, sans nom ni contenu d'entité. Un échec marque la ligne `failed` avec un
 * code d'erreur seulement (jamais un message pouvant contenir une donnée).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { Clock, Locale } from '@biovigil/contracts';
import { PrismaSettingsReader, SystemClock } from '@biovigil/deadlines';
import { EMAIL_ENABLED_FLAG, type EmailTransport } from './email.js';
import { interpolate, message, renderTemplate, type NotificationParams } from './render.js';
import { CORE_DAILY_DIGEST, type NotificationTemplateRegistry } from './templates.js';

/** Options de l'envoi. */
export interface EmailDispatcherOptions {
  prisma: PrismaClient;
  templates: NotificationTemplateRegistry;
  transport: EmailTransport;
  /** URL de base de l'interface web (lien vers la boîte de réception). */
  webBaseUrl?: string;
  clock?: Clock;
  batchSize?: number;
}

/** Rapport d'un envoi. */
export interface EmailDispatchReport {
  sent: number;
  failed: number;
  /** Canal désactivé (flag) : aucun envoi. */
  disabled: boolean;
}

type QueuedRow = Awaited<ReturnType<PrismaClient['notification']['findMany']>>[number];

/** Envoi des courriels en file. */
export class EmailDispatcher {
  private readonly clock: Clock;

  constructor(private readonly opts: EmailDispatcherOptions) {
    this.clock = opts.clock ?? new SystemClock();
  }

  private async enabled(): Promise<boolean> {
    return new PrismaSettingsReader(this.opts.prisma).flag(EMAIL_ENABLED_FLAG);
  }

  private link(locale: Locale): string {
    if (!this.opts.webBaseUrl) return '';
    const url = `${this.opts.webBaseUrl.replace(/\/$/, '')}/${locale}/notifications`;
    return `\n\n${interpolate(message(locale, 'core.notifications.email.link'), {}, locale)} ${url}`;
  }

  private async queued(daily: boolean): Promise<QueuedRow[]> {
    const rows = await this.opts.prisma.notification.findMany({
      where: { channel: 'email', status: 'queued' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: this.opts.batchSize ?? 500,
    });
    if (rows.length === 0) return [];
    const prefs = await this.opts.prisma.notificationPreference.findMany({
      where: { userId: { in: [...new Set(rows.map((r) => r.recipientId))] }, digest: 'daily' },
    });
    const isDaily = new Set(prefs.map((p) => `${p.userId}|${p.templateCode}`));
    return rows.filter((r) => isDaily.has(`${r.recipientId}|${r.templateCode}`) === daily);
  }

  private async recipients(ids: string[]) {
    const users = await this.opts.prisma.user.findMany({
      where: { id: { in: ids }, status: 'active' },
      select: { id: true, email: true, locale: true },
    });
    return new Map(users.map((u) => [u.id, u]));
  }

  private async mark(ids: string[], ok: boolean, code?: string): Promise<void> {
    await this.opts.prisma.notification.updateMany({
      where: { id: { in: ids }, status: 'queued' },
      data: ok
        ? { status: 'sent', sentAt: this.clock.now() }
        : { status: 'failed', error: code ?? 'SEND_FAILED' },
    });
  }

  /** Envoie les courriels immédiats en file. */
  async dispatchImmediate(): Promise<EmailDispatchReport> {
    const report: EmailDispatchReport = { sent: 0, failed: 0, disabled: false };
    if (!(await this.enabled())) return { ...report, disabled: true };
    const rows = await this.queued(false);
    const users = await this.recipients(rows.map((r) => r.recipientId));
    for (const r of rows) {
      const user = users.get(r.recipientId);
      if (!user || !this.opts.templates.has(r.templateCode)) {
        await this.mark([r.id], false, user ? 'UNKNOWN_TEMPLATE' : 'RECIPIENT_INACTIVE');
        report.failed += 1;
        continue;
      }
      const locale = user.locale as Locale;
      const { subject, body } = renderTemplate(
        this.opts.templates.get(r.templateCode),
        r.params as unknown as NotificationParams,
        locale,
      );
      try {
        await this.opts.transport.send({ to: user.email, subject, text: body + this.link(locale) });
        await this.mark([r.id], true);
        report.sent += 1;
      } catch {
        await this.mark([r.id], false);
        report.failed += 1;
      }
    }
    return report;
  }

  /** Envoie un résumé quotidien par destinataire (préférence `daily`). */
  async dispatchDigest(): Promise<EmailDispatchReport> {
    const report: EmailDispatchReport = { sent: 0, failed: 0, disabled: false };
    if (!(await this.enabled())) return { ...report, disabled: true };
    const rows = await this.queued(true);
    const byUser = new Map<string, QueuedRow[]>();
    for (const r of rows) byUser.set(r.recipientId, [...(byUser.get(r.recipientId) ?? []), r]);
    const users = await this.recipients([...byUser.keys()]);
    for (const [userId, items] of byUser) {
      const ids = items.map((i) => i.id);
      const user = users.get(userId);
      if (!user) {
        await this.mark(ids, false, 'RECIPIENT_INACTIVE');
        report.failed += ids.length;
        continue;
      }
      const locale = user.locale as Locale;
      const lines = items
        .filter((i) => this.opts.templates.has(i.templateCode))
        .map(
          (i) =>
            `- ${
              renderTemplate(
                this.opts.templates.get(i.templateCode),
                i.params as unknown as NotificationParams,
                locale,
              ).subject
            }`,
        );
      const head = renderTemplate(
        CORE_DAILY_DIGEST,
        { count: { kind: 'count', value: items.length } },
        locale,
      );
      try {
        await this.opts.transport.send({
          to: user.email,
          subject: head.subject,
          text: `${head.body}\n\n${lines.join('\n')}${this.link(locale)}`,
        });
        await this.mark(ids, true);
        report.sent += 1;
      } catch {
        await this.mark(ids, false);
        report.failed += ids.length;
      }
    }
    return report;
  }
}
