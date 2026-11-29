/**
 * Service de notifications (M0 §7.1.10 ; lot M0-47) sur PostgreSQL (`notifications`,
 * `notification_preferences`).
 *
 * - `notify` : gabarit enregistré (d'un module donné avec `forModule`), paramètres sûrs
 *   seulement ({@link validateParams}), destinataires résolus en utilisateurs actifs ; une
 *   notification interne par destinataire et, **si** `notifications.email_enabled` est approuvé
 *   (défaut `false`, QO-52), le gabarit prévoit le courriel et la préférence le permet, une
 *   notification courriel « en file » envoyée par {@link EmailDispatcher}. Les lignes sont
 *   écrites dans la transaction de l'appelant si elle est fournie.
 * - `inbox` / `markRead` : boîte de réception de l'acteur (rendu dans sa langue), lecture
 *   limitée à ses propres notifications.
 * - Préférences par gabarit (courriel oui/non, immédiat ou résumé quotidien).
 *
 * Les paramètres stockés (`params`) ne contiennent que des `SafeParam` : aucune PII.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  MAX_PAGE_LIMIT,
  m0Api,
  uuidSchema,
  type Clock,
  type EntityRef,
  type InboxItem,
  type ModuleCode,
  type NotificationService,
  type NotifyInput,
  type Page,
  type PageRequest,
  type Recipient,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import {
  PrismaRecipientResolver,
  PrismaSettingsReader,
  SystemClock,
  type Db,
  type FlagReader,
} from '@biovigil/deadlines';
import { EMAIL_ENABLED_FLAG } from './email.js';
import { renderTemplate, validateParams, type NotificationParams } from './render.js';
import { templatePrefixFor, type NotificationTemplateRegistry } from './templates.js';

/** Préférence d'un gabarit. */
export interface NotificationPreferenceView {
  templateCode: string;
  emailEnabled: boolean;
  digest: 'immediate' | 'daily';
}

/** Dépendances du service. */
export interface PrismaNotificationServiceOptions {
  prisma: PrismaClient;
  templates: NotificationTemplateRegistry;
  clock?: Clock;
  /** Flags (défaut : en base, valeur prudente si absent). */
  flags?: (db: Db) => FlagReader;
  resolver?: PrismaRecipientResolver;
}

type Ctx = RequestContext & { tx?: TxClient };

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(s: string): { createdAt: Date; id: string } {
  const [at, id] = Buffer.from(s, 'base64url').toString('utf8').split('|');
  const createdAt = new Date(at ?? '');
  if (!id || Number.isNaN(createdAt.getTime()) || !uuidSchema.safeParse(id).success) {
    throw new BiovigilError('VALIDATION', 'errors.pagination.invalid_cursor');
  }
  return { createdAt, id };
}

/** Service de notifications PostgreSQL. */
export class PrismaNotificationService implements NotificationService {
  readonly templates: NotificationTemplateRegistry;
  private readonly prisma: PrismaClient;
  private readonly clock: Clock;
  private readonly flags: (db: Db) => FlagReader;
  private readonly resolver: PrismaRecipientResolver;

  constructor(opts: PrismaNotificationServiceOptions) {
    this.prisma = opts.prisma;
    this.templates = opts.templates;
    this.clock = opts.clock ?? new SystemClock();
    this.flags = opts.flags ?? ((db) => new PrismaSettingsReader(db));
    this.resolver = opts.resolver ?? new PrismaRecipientResolver(() => this.clock.now());
  }

  /** Vue limitée aux gabarits d'un module. */
  forModule(module: ModuleCode): NotificationService {
    return {
      notify: (ctx, input) => {
        if (!String(input?.template).startsWith(templatePrefixFor(module))) {
          throw new BiovigilError('FORBIDDEN', 'errors.notifications.foreign_template', {
            template: String(input?.template),
            module,
          });
        }
        return this.notify(ctx, input);
      },
      markRead: (ctx, ids) => this.markRead(ctx, ids),
      inbox: (ctx, page) => this.inbox(ctx, page),
    };
  }

  private run<T>(ctx: Ctx, fn: (db: Db) => Promise<T>): Promise<T> {
    if (ctx.tx) return fn(ctx.tx as unknown as Db);
    return this.prisma.$transaction((db) => fn(db));
  }

  async notify(ctx: Ctx, input: NotifyInput): Promise<{ notificationIds: UUID[] }> {
    const template = this.templates.get(input?.template);
    const params = validateParams(template, input.params);
    if (!Array.isArray(input.to) || input.to.some((r) => 'owner' in r)) {
      throw new BiovigilError('VALIDATION', 'errors.notifications.recipients', {
        template: template.code,
      });
    }
    return this.run(ctx, async (db) => {
      const userIds = await this.resolver.resolve(db, input.to);
      return {
        notificationIds: await this.write(db, template.code, params, userIds, input.entity),
      };
    });
  }

  /** Notifie des utilisateurs déjà résolus (pont des échéances) ; renvoie les identifiants. */
  async notifyResolved(
    db: Db,
    input: { template: string; params: NotificationParams; to: Recipient[]; entity?: EntityRef },
  ): Promise<{ notificationIds: UUID[]; recipientUserIds: UUID[] }> {
    const template = this.templates.get(input.template);
    const params = validateParams(template, input.params);
    const recipientUserIds = await this.resolver.resolve(db, input.to);
    const notificationIds = await this.write(
      db,
      template.code,
      params,
      recipientUserIds,
      input.entity,
    );
    return { notificationIds, recipientUserIds };
  }

  private async write(
    db: Db,
    code: string,
    params: NotificationParams,
    userIds: readonly UUID[],
    entity?: EntityRef,
  ): Promise<UUID[]> {
    if (userIds.length === 0) return [];
    const template = this.templates.get(code);
    const now = this.clock.now();
    const emailOn =
      template.channels.includes('email') && (await this.flags(db).flag(EMAIL_ENABLED_FLAG));
    const prefs = emailOn
      ? await db.notificationPreference.findMany({
          where: { userId: { in: [...userIds] }, templateCode: code },
        })
      : [];
    const optedOut = new Set(prefs.filter((p) => !p.emailEnabled).map((p) => p.userId));
    const base = {
      templateCode: code,
      params: params as unknown as Prisma.InputJsonValue,
      ...(entity
        ? { entityModule: entity.module, entityType: entity.type, entityId: entity.id }
        : {}),
      createdAt: now,
    };
    const ids: UUID[] = [];
    for (const userId of userIds) {
      if (template.channels.includes('in_app')) {
        const row = await db.notification.create({
          data: { ...base, recipientId: userId, channel: 'in_app', status: 'sent', sentAt: now },
          select: { id: true },
        });
        ids.push(row.id as UUID);
      }
      if (emailOn && !optedOut.has(userId)) {
        const row = await db.notification.create({
          data: { ...base, recipientId: userId, channel: 'email', status: 'queued' },
          select: { id: true },
        });
        ids.push(row.id as UUID);
      }
    }
    return ids;
  }

  async markRead(ctx: RequestContext, ids: UUID[]): Promise<void> {
    const parsed = m0Api.notificationsReadBodySchema.safeParse({ ids });
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.notifications.invalid_ids');
    }
    await this.prisma.notification.updateMany({
      where: {
        id: { in: parsed.data.ids },
        recipientId: ctx.actor.id,
        channel: 'in_app',
        readAt: null,
      },
      data: { readAt: this.clock.now(), status: 'read' },
    });
  }

  async inbox(ctx: RequestContext, page: PageRequest = {}): Promise<Page<InboxItem>> {
    const limit = Math.min(Math.max(page.limit ?? 50, 1), MAX_PAGE_LIMIT);
    const where: Prisma.NotificationWhereInput = { recipientId: ctx.actor.id, channel: 'in_app' };
    if (page.cursor) {
      const c = decodeCursor(page.cursor);
      where.OR = [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }];
    }
    const rows = await this.prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit).map((r): InboxItem => {
      const rendered = this.templates.has(r.templateCode)
        ? renderTemplate(
            this.templates.get(r.templateCode),
            r.params as unknown as NotificationParams,
            ctx.locale,
          ).body
        : '';
      return {
        id: r.id as UUID,
        template: r.templateCode,
        rendered,
        ...(r.entityModule && r.entityType && r.entityId
          ? {
              entity: {
                module: r.entityModule as ModuleCode,
                type: r.entityType,
                id: r.entityId as UUID,
              },
            }
          : {}),
        createdAt: r.createdAt.toISOString(),
        ...(r.readAt ? { readAt: r.readAt.toISOString() } : {}),
      };
    });
    const last = rows.length > limit ? rows[limit - 1] : undefined;
    return { items, ...(last ? { nextCursor: encodeCursor(last.createdAt, last.id) } : {}) };
  }

  /** Préférences de l'acteur pour chaque gabarit qui prévoit le courriel. */
  async preferences(ctx: RequestContext): Promise<{ items: NotificationPreferenceView[] }> {
    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId: ctx.actor.id },
    });
    const byCode = new Map(rows.map((r) => [r.templateCode, r]));
    return {
      items: this.templates
        .list()
        .filter((t) => t.channels.includes('email') && t.code !== 'core.daily_digest')
        .map((t) => {
          const r = byCode.get(t.code);
          return {
            templateCode: t.code,
            emailEnabled: r ? r.emailEnabled : true,
            digest: r?.digest === 'daily' ? 'daily' : 'immediate',
          };
        }),
    };
  }

  /** Enregistre les préférences de l'acteur. */
  async setPreferences(
    ctx: RequestContext,
    input: { items: NotificationPreferenceView[] },
  ): Promise<{ items: NotificationPreferenceView[] }> {
    const parsed = m0Api.notificationPreferencesSchema.safeParse(input);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.notifications.invalid_preferences');
    }
    for (const p of parsed.data.items) this.templates.get(p.templateCode);
    await this.prisma.$transaction(async (db) => {
      for (const p of parsed.data.items) {
        await db.notificationPreference.upsert({
          where: { userId_templateCode: { userId: ctx.actor.id, templateCode: p.templateCode } },
          create: { userId: ctx.actor.id, ...p },
          update: { emailEnabled: p.emailEnabled, digest: p.digest },
        });
      }
    });
    return this.preferences(ctx);
  }
}
