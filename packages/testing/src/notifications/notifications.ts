/**
 * Simulacre en mémoire de `NotificationService` (M0 §7.1.10 ; REQ-M0-060, REQ-M0-063) : seuls
 * des paramètres sûrs (`SafeParam` : référence `BIO-…`, date, compte, clé i18n) sont acceptés,
 * conformes aux types déclarés par le gabarit ; aucune chaîne libre, donc aucune PII. Le
 * courriel rendu ne contient que les clés i18n, les paramètres sûrs et un lien.
 *
 * @packageDocumentation
 */
import {
  SafeParam,
  type EntityRef,
  type InboxItem,
  type NotificationService,
  type NotificationTemplateDef,
  type NotifyInput,
  type Page,
  type PageRequest,
  type Recipient,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  fail,
  paginate,
  resolveKit,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';

/** Courriel factice « envoyé ». */
export interface FakeEmail {
  notificationId: UUID;
  toUserId: UUID;
  subject: string;
  body: string;
}

/** Résolution des destinataires (annuaire synthétique). */
export interface RecipientDirectory {
  /** Utilisateurs d'un rôle. */
  role?: Record<string, UUID[]>;
  /** Listes d'astreinte (clé de paramètre, ex. `m4.oncall.rsd`). */
  oncall?: Record<string, UUID[]>;
  /** Propriétaire d'une entité. */
  ownerOf?: (entity: EntityRef) => UUID | undefined;
}

/** Préférence de notification (forme de `notificationPreferenceSchema`). */
export interface NotificationPreference {
  templateCode: string;
  emailEnabled: boolean;
  digest: 'immediate' | 'daily';
}

/** Options du simulacre de notifications. */
export interface InMemoryNotificationOptions extends BusinessMockOptions {
  templates?: readonly NotificationTemplateDef[];
  directory?: RecipientDirectory;
  /** Base des liens dans les courriels (domaine fictif par défaut). */
  linkBaseUrl?: string;
}

interface StoredNotification {
  item: InboxItem;
  userId: UUID;
}

function render(params: NotifyInput['params']): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${(params[k] as { value: string | number }).value}`)
    .join('; ');
}

/** Simulacre de `NotificationService`. */
export class InMemoryNotificationService implements NotificationService {
  readonly kit: BusinessKit;
  private readonly templates = new Map<string, NotificationTemplateDef>();
  private readonly directory: RecipientDirectory;
  private readonly linkBase: string;
  private readonly stored: StoredNotification[] = [];
  private readonly emails: FakeEmail[] = [];
  private readonly prefs = new Map<UUID, NotificationPreference[]>();

  constructor(options: InMemoryNotificationOptions = {}) {
    this.kit = resolveKit(options);
    for (const t of options.templates ?? []) this.registerTemplate(t);
    this.directory = options.directory ?? {};
    this.linkBase = options.linkBaseUrl ?? 'https://biovigil.example.test';
  }

  /** Déclare un gabarit. */
  registerTemplate(t: NotificationTemplateDef): void {
    if (!/^(core|m[1-8])\.[a-z0-9_.]+$/.test(t.code)) {
      fail('VALIDATION', 'notifications.errors.template_code', { template: t.code });
    }
    this.templates.set(t.code, structuredClone(t));
  }

  /** Courriels « envoyés » (outil de test). */
  sentEmails(): FakeEmail[] {
    return this.emails.map((e) => ({ ...e }));
  }

  /** Préférences d'un utilisateur (défaut : courriel immédiat pour chaque gabarit). */
  getPreferences(ctx: RequestContext): NotificationPreference[] {
    return (
      this.prefs.get(ctx.actor.id) ??
      [...this.templates.values()]
        .filter((t) => t.channels.includes('email'))
        .map((t) => ({ templateCode: t.code, emailEnabled: true, digest: 'immediate' as const }))
    );
  }

  /** Remplace les préférences d'un utilisateur. */
  setPreferences(ctx: RequestContext, items: NotificationPreference[]): NotificationPreference[] {
    for (const p of items) {
      if (!this.templates.has(p.templateCode)) {
        fail('VALIDATION', 'notifications.errors.unknown_template', { template: p.templateCode });
      }
    }
    this.prefs.set(
      ctx.actor.id,
      items.map((p) => ({ ...p })),
    );
    return this.getPreferences(ctx);
  }

  /**
   * Résout les destinataires : utilisateur, rôle (annuaire fourni, sinon utilisateurs actifs de
   * l'annuaire du cœur), liste d'astreinte (annuaire fourni), propriétaire de l'entité.
   */
  private async resolve(to: Recipient[], entity: EntityRef | undefined): Promise<UUID[]> {
    const out = new Set<UUID>();
    for (const r of to) {
      if ('userId' in r) out.add(r.userId);
      else if ('role' in r) {
        const listed = this.directory.role?.[r.role];
        if (listed) for (const u of listed) out.add(u);
        else {
          for (const u of await this.kit.core.authz.listAuthorizedUsers()) {
            if (u.roles.some((x) => x.code === r.role)) out.add(u.userId);
          }
        }
      } else if ('oncall' in r) for (const u of this.directory.oncall?.[r.oncall] ?? []) out.add(u);
      else if (entity) {
        const owner = this.directory.ownerOf?.(entity);
        if (owner) out.add(owner);
      }
    }
    return [...out];
  }

  async notify(ctx: RequestContext, input: NotifyInput): Promise<{ notificationIds: UUID[] }> {
    const template = this.templates.get(input.template);
    if (!template) {
      fail('VALIDATION', 'notifications.errors.unknown_template', { template: input.template });
    }
    if (!Array.isArray(input.to) || input.to.length === 0) {
      fail('VALIDATION', 'notifications.errors.no_recipient');
    }
    const declared = Object.keys(template.params).sort();
    const given = Object.keys(input.params ?? {}).sort();
    if (declared.join(',') !== given.join(',')) {
      fail('VALIDATION', 'notifications.errors.params_mismatch', { declared, given });
    }
    for (const name of given) {
      const value: unknown = input.params[name];
      const parsed = SafeParam.safeParse(value);
      // Le nom du paramètre seulement (jamais sa valeur, qui pourrait être une PII).
      if (!parsed.success || parsed.data.kind !== template.params[name]) {
        fail('VALIDATION', 'notifications.errors.unsafe_param', { param: name });
      }
    }
    const recipients = await this.resolve(input.to, input.entity);
    // Courriel désactivé par défaut (flag `notifications.email_enabled`, valeur prudente).
    const emailEnabled = await this.kit.core.settings.flag('notifications.email_enabled');
    const rendered = `${template.bodyKey} | ${render(input.params)}`;
    const link = input.entity
      ? `${this.linkBase}/${input.entity.module}/${input.entity.type}/${input.entity.id}`
      : this.linkBase;
    const now = this.kit.clock.now().toISOString();
    const ids: UUID[] = [];
    for (const userId of recipients) {
      const id = this.kit.id();
      ids.push(id);
      if (template.channels.includes('in_app')) {
        this.stored.push({
          userId,
          item: {
            id,
            template: template.code,
            rendered,
            ...(input.entity ? { entity: { ...input.entity } } : {}),
            createdAt: now,
          },
        });
      }
      const pref = this.prefs.get(userId)?.find((p) => p.templateCode === template.code);
      if (emailEnabled && template.channels.includes('email') && (pref?.emailEnabled ?? true)) {
        this.emails.push({
          notificationId: id,
          toUserId: userId,
          subject: `${template.subjectKey} | ${render(input.params)}`,
          body: `${rendered}\n${link}`,
        });
      }
    }
    return { notificationIds: ids };
  }

  async markRead(ctx: RequestContext, ids: UUID[]): Promise<void> {
    const now = this.kit.clock.now().toISOString();
    for (const n of this.stored) {
      if (n.userId === ctx.actor.id && ids.includes(n.item.id) && !n.item.readAt)
        n.item.readAt = now;
    }
  }

  async inbox(ctx: RequestContext, page: PageRequest = {}): Promise<Page<InboxItem>> {
    const items = this.stored
      .filter((n) => n.userId === ctx.actor.id)
      .map((n) => ({ ...n.item }))
      .reverse();
    return paginate(items, page);
  }
}
