/**
 * Service de notifications contre PostgreSQL (M0-47) : notifications internes, canal courriel
 * désactivé par défaut (QO-52), préférences, résumé quotidien, canari PII, pont des échéances.
 * REQ-M0-060, REQ-M0-063. Données synthétiques seulement.
 */
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m1, type RequestContext, type TxClient, type UUID } from '@biovigil/contracts';
import {
  DeadlineRuleRegistry,
  DeadlineScheduler,
  FakeClock,
  PrismaDeadlineService,
} from '@biovigil/deadlines';
import { PrismaEventBus } from '@biovigil/events';
import { createInMemoryCore } from '@biovigil/testing';
import {
  CORE_DEADLINE_REMINDER,
  EmailDispatcher,
  InMemoryEmailTransport,
  NotificationDeadlineDispatcher,
  NotificationTemplateRegistry,
  PrismaNotificationService,
} from '../src/index.js';
import { NotificationsController, NotificationsHttpModule } from '../src/http/index.js';
import {
  PII_CANARY,
  USERS,
  createMigratedDb,
  hasDatabase,
  rejection,
  seedUsers,
  setEmailFlag,
  userContext,
} from './helpers.js';

const reminderParams = {
  rule: { kind: 'enum' as const, value: 'core.deadlines.rules.import_review.title' },
  dueAt: { kind: 'date' as const, value: '2027-06-25T03:59:59Z' },
};

describe.skipIf(!hasDatabase)('Service de notifications (PostgreSQL)', () => {
  let db: { url: string; drop: () => Promise<void> };
  let prisma: PrismaClient;
  let clock: FakeClock;
  let templates: NotificationTemplateRegistry;
  let service: PrismaNotificationService;
  let transport: InMemoryEmailTransport;
  let email: EmailDispatcher;

  beforeAll(async () => {
    db = await createMigratedDb('svc');
    prisma = new PrismaClient({ datasourceUrl: db.url });
    await seedUsers(prisma);
    clock = new FakeClock('2027-06-20T12:00:00Z');
    templates = new NotificationTemplateRegistry();
    service = new PrismaNotificationService({ prisma, templates, clock });
    transport = new InMemoryEmailTransport();
    email = new EmailDispatcher({
      prisma,
      templates,
      transport,
      clock,
      webBaseUrl: 'https://biovigil.exemple.test/',
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('QO-52 : notifications internes seulement tant que le courriel n’est pas approuvé', async () => {
    const { notificationIds } = await service.notify(userContext(USERS.en), {
      template: CORE_DEADLINE_REMINDER.code,
      to: [{ userId: USERS.fr }, { role: 'pv_head' }, { userId: USERS.gone }],
      params: reminderParams,
      entity: { module: 'm0', type: 'import_batch', id: randomUUID() as UUID },
    });
    expect(notificationIds).toHaveLength(2);
    const rows = await prisma.notification.findMany({ where: { id: { in: notificationIds } } });
    expect(rows.every((r) => r.channel === 'in_app' && r.status === 'sent')).toBe(true);
    expect(await prisma.notification.count({ where: { channel: 'email' } })).toBe(0);
    expect(await email.dispatchImmediate()).toEqual({ sent: 0, failed: 0, disabled: true });
    expect(await email.dispatchDigest()).toEqual({ sent: 0, failed: 0, disabled: true });
  });

  it('boîte de réception rendue dans la langue de l’utilisateur ; lecture de ses seules notifications', async () => {
    const fr = await service.inbox(userContext(USERS.fr, 'fr'));
    expect(fr.items[0]!.rendered).toBe(
      "L'échéance « Revue des items d'import à confirmer » arrive le 24 juin 2027 à 23 h 59 (heure de l'Est).",
    );
    expect(fr.items[0]!.entity?.type).toBe('import_batch');
    const en = await service.inbox(userContext(USERS.fr, 'en'));
    expect(en.items[0]!.rendered).toContain('Review of import items to confirm');
    const id = fr.items[0]!.id;
    await service.markRead(userContext(USERS.pvHead), [id]);
    expect((await service.inbox(userContext(USERS.fr))).items[0]!.readAt).toBeUndefined();
    await service.markRead(userContext(USERS.fr), [id]);
    expect((await service.inbox(userContext(USERS.fr))).items[0]!.readAt).toBeDefined();
    expect((await rejection(service.markRead(userContext(USERS.fr), []))).code).toBe('VALIDATION');
  });

  it('pagination de la boîte de réception', async () => {
    for (let i = 0; i < 3; i += 1) {
      clock.advance({ minutes: 1 });
      await service.notify(userContext(USERS.en), {
        template: CORE_DEADLINE_REMINDER.code,
        to: [{ userId: USERS.en }],
        params: reminderParams,
      });
    }
    const p1 = await service.inbox(userContext(USERS.en), { limit: 2 });
    expect(p1.items).toHaveLength(2);
    const p2 = await service.inbox(userContext(USERS.en), { limit: 2, cursor: p1.nextCursor! });
    expect(p2.items).toHaveLength(1);
    expect(p2.nextCursor).toBeUndefined();
    expect((await rejection(service.inbox(userContext(USERS.en), { cursor: 'x' }))).code).toBe(
      'VALIDATION',
    );
  });

  it('REQ-M0-063 : texte libre refusé, destinataire « owner » refusé, gabarit d’un autre module refusé', async () => {
    const free = await rejection(
      service.notify(userContext(USERS.en), {
        template: CORE_DEADLINE_REMINDER.code,
        to: [{ userId: USERS.fr }],
        params: { ...reminderParams, rule: { kind: 'enum', value: PII_CANARY } as never },
      }),
    );
    expect(free.code).toBe('VALIDATION');
    expect(free.text).not.toContain(PII_CANARY);
    expect(
      (
        await rejection(
          service.notify(userContext(USERS.en), {
            template: CORE_DEADLINE_REMINDER.code,
            to: [{ owner: true }],
            params: reminderParams,
          }),
        )
      ).key,
    ).toBe('errors.notifications.recipients');
    expect(
      (
        await rejection(async () =>
          service.forModule('m1').notify(userContext(USERS.en), {
            template: CORE_DEADLINE_REMINDER.code,
            to: [{ userId: USERS.fr }],
            params: reminderParams,
          }),
        )
      ).code,
    ).toBe('FORBIDDEN');
    expect(
      (
        await rejection(
          service.forModule('m0').notify(userContext(USERS.en), {
            template: 'core.unknown',
            to: [{ userId: USERS.fr }],
            params: reminderParams,
          }),
        )
      ).key,
    ).toBe('errors.notifications.unknown_template');
  });

  it('REQ-M0-060 REQ-M0-063 : courriel sans PII (canari) : texte du gabarit, date et lien seulement', async () => {
    await setEmailFlag(prisma, true);
    const { notificationIds } = await service.notify(userContext(USERS.en), {
      template: CORE_DEADLINE_REMINDER.code,
      to: [{ userId: USERS.fr }, { userId: USERS.en }],
      params: reminderParams,
    });
    expect(notificationIds).toHaveLength(4);
    const report = await email.dispatchImmediate();
    expect(report).toEqual({ sent: 2, failed: 0, disabled: false });
    const toFr = transport.sent.find((m) => m.to === 'fr@exemple.test')!;
    expect(toFr.subject).toBe("Rappel d'échéance : Revue des items d'import à confirmer");
    expect(toFr.text).toContain('24 juin 2027');
    expect(toFr.text).toContain('https://biovigil.exemple.test/fr/notifications');
    const toEn = transport.sent.find((m) => m.to === 'en@exemple.test')!;
    expect(toEn.text).toContain('https://biovigil.exemple.test/en/notifications');
    for (const m of transport.sent) {
      expect(JSON.stringify(m)).not.toContain(PII_CANARY);
      expect(m.text).not.toContain('Synthetic User');
    }
    expect((await email.dispatchImmediate()).sent).toBe(0);
  });

  it('préférences : retrait du courriel, résumé quotidien', async () => {
    const ctx = userContext(USERS.fr);
    const defaults = await service.preferences(ctx);
    expect(defaults.items.map((p) => p.templateCode)).toEqual([
      'core.deadline_escalated',
      'core.deadline_reminder',
    ]);
    expect(defaults.items.every((p) => p.emailEnabled && p.digest === 'immediate')).toBe(true);
    await service.setPreferences(ctx, {
      items: [{ templateCode: 'core.deadline_reminder', emailEnabled: false, digest: 'immediate' }],
    });
    await service.setPreferences(userContext(USERS.en), {
      items: [{ templateCode: 'core.deadline_reminder', emailEnabled: true, digest: 'daily' }],
    });
    expect(
      (
        await rejection(
          service.setPreferences(ctx, {
            items: [{ templateCode: 'core.nope', emailEnabled: true, digest: 'daily' }],
          }),
        )
      ).code,
    ).toBe('VALIDATION');
    expect(
      (await rejection(service.setPreferences(ctx, { items: [{ templateCode: 'x' }] } as never)))
        .code,
    ).toBe('VALIDATION');
    const before = transport.sent.length;
    const { notificationIds } = await service.notify(userContext(USERS.pvHead), {
      template: CORE_DEADLINE_REMINDER.code,
      to: [{ userId: USERS.fr }, { userId: USERS.en }],
      params: reminderParams,
    });
    // fr : interne seulement (retrait) ; en : interne + courriel en file (résumé).
    expect(notificationIds).toHaveLength(3);
    expect((await email.dispatchImmediate()).sent).toBe(0);
    const digest = await email.dispatchDigest();
    expect(digest).toEqual({ sent: 1, failed: 0, disabled: false });
    const last = transport.sent.at(-1)!;
    expect(transport.sent.length).toBe(before + 1);
    expect(last.subject).toBe('BioVigil: 1 notification(s)');
    expect(last.text).toContain('- Deadline reminder: Review of import items to confirm');
  });

  it('un échec d’envoi marque la notification failed avec un code seulement', async () => {
    await service.setPreferences(userContext(USERS.en), {
      items: [{ templateCode: 'core.deadline_reminder', emailEnabled: true, digest: 'immediate' }],
    });
    transport.failFor.add('en@exemple.test');
    const { notificationIds } = await service.notify(userContext(USERS.pvHead), {
      template: CORE_DEADLINE_REMINDER.code,
      to: [{ userId: USERS.en }],
      params: reminderParams,
    });
    expect((await email.dispatchImmediate()).failed).toBe(1);
    const row = await prisma.notification.findFirstOrThrow({
      where: { id: { in: notificationIds }, channel: 'email' },
    });
    expect(row.status).toBe('failed');
    expect(row.error).toBe('SEND_FAILED');
    transport.failFor.clear();
    // Destinataire désactivé entre la mise en file et l'envoi.
    await prisma.notification.create({
      data: {
        recipientId: USERS.gone,
        channel: 'email',
        templateCode: CORE_DEADLINE_REMINDER.code,
        params: reminderParams,
        status: 'queued',
      },
    });
    expect((await email.dispatchImmediate()).failed).toBe(1);
    await setEmailFlag(prisma, false);
  });

  it('pont des échéances : rappels et escalades notifiés dans la transaction du rappel', async () => {
    const core = createInMemoryCore({ strictEntityTypes: false });
    const bus = new PrismaEventBus({ prisma, manifests: [m1.M1_MANIFEST], now: () => clock.now() });
    const deadlines = new PrismaDeadlineService({
      prisma,
      rules: new DeadlineRuleRegistry([m1.M1_MANIFEST]),
      bus,
      audit: core.audit,
      clock,
    });
    clock.set('2027-06-10T12:00:00Z');
    const ctx: RequestContext = userContext(USERS.fr);
    const view = await prisma.$transaction((tx) =>
      deadlines.forModule('m1').schedule(
        { ...ctx, tx: tx as unknown as TxClient },
        {
          rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
          entity: { module: 'm1', type: 'icsr_case', id: randomUUID() as UUID },
          day0: '2027-06-09',
          day0Evidence: { note: 'jour 0 synthétique' },
          owner: { userId: USERS.fr },
        },
      ),
    );
    const scheduler = new DeadlineScheduler({
      prisma,
      bus,
      audit: core.audit,
      clock,
      dispatcher: new NotificationDeadlineDispatcher(service),
    });
    const before = await prisma.notification.count({ where: { recipientId: USERS.pvHead } });
    clock.set('2027-06-22T12:00:30Z'); // J-5 et J-2 dus, escalade de niveau 1 (pv_head)
    const report = await scheduler.tick();
    expect(report).toMatchObject({ reminders: 2, escalations: 1, failures: 0 });
    const sent = await prisma.deadlineReminder.findMany({ where: { deadlineId: view.id } });
    expect(sent.find((r) => r.kind === 'escalation')!.recipients).toEqual([USERS.pvHead]);
    expect(await prisma.notification.count({ where: { recipientId: USERS.pvHead } })).toBe(
      before + 1,
    );
    const inbox = await service.inbox(userContext(USERS.pvHead, 'fr'));
    expect(inbox.items[0]!.template).toBe('core.deadline_escalated');
    // Titre de règle M1 absent des messages : clé de repli.
    expect(inbox.items[0]!.rendered).toContain('Échéance réglementaire');
    expect(inbox.items[0]!.entity).toEqual(view.entity);
  });

  it('module Nest : boîte de réception, lecture et préférences (session)', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        NotificationsHttpModule.forRoot({
          service,
          context: (r) => (r as { ctx: RequestContext }).ctx,
        }),
      ],
    }).compile();
    const c = moduleRef.get(NotificationsController);
    const req = { ctx: userContext(USERS.pvHead) };
    const page = await c.inbox(req, { limit: '1' });
    expect(page.items).toHaveLength(1);
    expect((await rejection(c.inbox(req, { limit: 'abc' }))).code).toBe('VALIDATION');
    await c.read(req, { ids: [page.items[0]!.id] });
    expect((await rejection(c.read(req, { ids: [] }))).code).toBe('VALIDATION');
    expect((await c.preferences(req)).items).toHaveLength(2);
    const updated = await c.setPreferences(req, {
      items: [{ templateCode: 'core.deadline_escalated', emailEnabled: false, digest: 'daily' }],
    });
    expect(updated.items.find((p) => p.templateCode === 'core.deadline_escalated')).toEqual({
      templateCode: 'core.deadline_escalated',
      emailEnabled: false,
      digest: 'daily',
    });
    expect((await rejection(c.setPreferences(req, { items: 'x' }))).code).toBe('VALIDATION');
    const system = {
      ctx: {
        ...userContext(USERS.pvHead),
        actor: { ...userContext(USERS.pvHead).actor, kind: 'system' as const },
      },
    };
    expect((await rejection(c.inbox(system, {}))).code).toBe('FORBIDDEN');
    await moduleRef.close();
  });
});
