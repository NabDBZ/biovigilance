/**
 * Travailleur planifié (M0-45) contre PostgreSQL avec `FakeClock` : rappels J-5, J-2, J0 envoyés
 * une seule fois, manquement et escalade, échec isolé, destinataires. Données synthétiques.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EntityRef, UUID } from '@biovigil/contracts';
import {
  DeadlineScheduler,
  PrismaRecipientResolver,
  RecipientOnlyDispatcher,
  substituteOwner,
  uuidsOf,
  type DeadlineAlertDispatcher,
} from '../../src/index.js';
import {
  IDS,
  context,
  createEnv,
  createMigratedDb,
  hasDatabase,
  recordingDispatcher,
  seedPeople,
  type Env,
  type ScratchDb,
} from '../service/helpers.js';

const ADR_15D = 'M1_HC_SERIOUS_DOMESTIC_ADR_15D';
const m1Case = (): EntityRef => ({ module: 'm1', type: 'icsr_case', id: randomUUID() as UUID });

describe.skipIf(!hasDatabase)('Travailleur planifié des échéances (PostgreSQL, FakeClock)', () => {
  let db: ScratchDb;
  let env: Env;

  beforeAll(async () => {
    db = await createMigratedDb('sched');
    env = createEnv(db.url, undefined);
    await seedPeople(env.prisma);
  });

  afterAll(async () => {
    await env?.prisma.$disconnect();
    await db?.drop();
  });

  function scheduler(
    dispatcher: DeadlineAlertDispatcher,
    onError?: (id: string, e: unknown) => void,
  ) {
    return new DeadlineScheduler({
      prisma: env.prisma,
      bus: env.bus,
      audit: env.core.audit,
      clock: env.clock,
      dispatcher,
      ...(onError ? { onError } : {}),
    });
  }

  it('REQ-M0-064 : rappels J-5, J-2, J0 une seule fois, puis missed et escalade pv_head + qa', async () => {
    env.clock.set('2027-06-10T12:00:00Z');
    const view = await env.inTx(context(), (ctx) =>
      env.service.forModule('m1').schedule(ctx, {
        rule: ADR_15D,
        entity: m1Case(),
        day0: '2027-06-09',
        day0Evidence: { note: 'jour 0 synthétique' },
        owner: { userId: IDS.owner },
      }),
    );
    const rec = recordingDispatcher(
      new RecipientOnlyDispatcher(new PrismaRecipientResolver(() => env.clock.now())),
    );
    const s = scheduler(rec);
    expect(await s.tick()).toEqual({ missed: 0, reminders: 0, escalations: 0, failures: 0 });

    // J-5 à 08:00 HE (12:00Z en été) ; deux cycles : un seul envoi.
    env.clock.set('2027-06-19T12:00:00Z');
    expect((await s.tick()).reminders).toBe(1);
    expect((await s.tick()).reminders).toBe(0);
    // J-2 à 08:00 HE : rappel au propriétaire et escalade de niveau 1 (pv_head).
    env.clock.set('2027-06-22T12:00:30Z');
    expect(await s.tick()).toEqual({ missed: 0, reminders: 1, escalations: 1, failures: 0 });
    expect(await s.tick()).toEqual({ missed: 0, reminders: 0, escalations: 0, failures: 0 });
    env.clock.set('2027-06-24T12:00:00Z');
    expect((await s.tick()).reminders).toBe(1);
    // Échéance dépassée : missed, escalade de niveau 2.
    env.clock.set('2027-06-25T04:00:30Z');
    expect(await s.tick()).toEqual({ missed: 1, reminders: 0, escalations: 1, failures: 0 });
    expect(await s.tick()).toEqual({ missed: 0, reminders: 0, escalations: 0, failures: 0 });

    const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: view.id } });
    expect(row.status).toBe('missed');
    expect(row.lateByMinutes).toBe(1);
    expect(row.escalationLevel).toBe(2);

    const sent = await env.prisma.deadlineReminder.findMany({
      where: { deadlineId: view.id },
      orderBy: { sentAt: 'asc' },
    });
    expect(sent.map((r) => `${r.kind}:${r.offsetLabel}`)).toEqual([
      'reminder:J-5',
      'reminder:J-2',
      'escalation:N1',
      'reminder:J0',
      'escalation:N2',
    ]);
    expect(sent[0]!.recipients).toEqual([IDS.owner]);
    expect(sent[2]!.recipients).toEqual([IDS.pvHead]);
    // L'ancien pv_head désactivé n'est jamais notifié.
    expect([...sent[4]!.recipients].sort()).toEqual([IDS.pvHead, IDS.qa].sort());
    expect(rec.alerts.filter((a) => a.kind === 'escalation').map((a) => a.level)).toEqual([1, 2]);
    expect(rec.alerts[0]!.deadline.titleKey).toBe('m1.deadlines.hc_serious_domestic_adr_15d.title');

    const events = (await env.outbox()).filter((e) => JSON.stringify(e.payload).includes(view.id));
    expect(events.map((e) => e.name)).toEqual([
      'core.deadline.scheduled',
      'core.deadline.reminder_sent',
      'core.deadline.reminder_sent',
      'core.deadline.escalated',
      'core.deadline.reminder_sent',
      'core.deadline.missed',
      'core.deadline.escalated',
    ]);

    // Preuve tardive : reste missed, met_at et retard enregistrés ; plus d'escalade.
    const met = await env.inTx(context(), (ctx) =>
      env.service.forModule('m1').markMet(ctx, view.id, {
        kind: 'submission_ack',
        ref: 'BIO-SUB-2027-000010',
      }),
    );
    expect(met.status).toBe('missed');
    expect(met.lateByMinutes).toBe(1);
    env.clock.set('2027-06-27T12:00:00Z');
    expect((await s.tick()).escalations).toBe(0);
    const history = await env.service.history(context(), view.id);
    expect(history).toHaveLength(5);
  });

  it('niveau 3 par défaut : destinataires du paramètre escalation.level3.recipients', async () => {
    const rule = env.rules
      .list()
      .find(
        (r) =>
          !r.escalation && r.computation.kind === 'calendar_days' && !r.holidayCalendars?.length,
      );
    expect(rule).toBeDefined();
    await env.prisma.setting.create({
      data: { key: 'escalation.level3.recipients', value: [IDS.executive], updatedBy: IDS.qa },
    });
    env.clock.set('2027-08-01T12:00:00Z');
    const view = await env.inTx(context(), (ctx) =>
      env.service.forModule(rule!.module).schedule(ctx, {
        rule: rule!.code,
        entity: { module: rule!.module, type: 'synthetic_entity', id: randomUUID() as UUID },
        day0: '2027-08-01',
        day0Evidence: { note: 'jour 0 synthétique' },
        owner: { role: 'qa' },
      }),
    );
    const s = scheduler(
      new RecipientOnlyDispatcher(new PrismaRecipientResolver(() => env.clock.now())),
    );
    env.clock.set(new Date(Date.parse(view.dueAt) + 2 * 86_400_000));
    const report = await s.tick();
    expect(report.missed).toBe(1);
    expect(report.escalations).toBe(3);
    const n3 = await env.prisma.deadlineReminder.findFirstOrThrow({
      where: { deadlineId: view.id, offsetLabel: 'N3' },
    });
    expect(n3.recipients).toEqual([IDS.executive]);
    const n1 = await env.prisma.deadlineReminder.findFirstOrThrow({
      where: { deadlineId: view.id, offsetLabel: 'N1' },
    });
    // Propriétaire = rôle qa, puis pv_head (escalade par défaut, M0 §6.1).
    expect([...n1.recipients].sort()).toEqual([IDS.pvHead, IDS.qa].sort());
  });

  it('un échec isolé annule le rappel et n’arrête pas le cycle ; reprise au cycle suivant', async () => {
    env.clock.set('2027-09-01T12:00:00Z');
    const a = await env.inTx(context(), (ctx) =>
      env.service.forModule('m1').schedule(ctx, {
        rule: ADR_15D,
        entity: m1Case(),
        day0: '2027-09-01',
        day0Evidence: { note: 'jour 0 synthétique' },
        owner: { userId: IDS.owner },
      }),
    );
    let fail = true;
    const errors: string[] = [];
    const flaky: DeadlineAlertDispatcher = {
      async dispatch(ctx, alert) {
        if (fail && alert.deadline.id === a.id) throw new Error('canal indisponible');
        return { recipientUserIds: [] };
      },
    };
    const s = scheduler(flaky, (id) => errors.push(id));
    env.clock.set('2027-09-11T12:00:00Z'); // J-5
    const r1 = await s.tick();
    expect(r1.failures).toBeGreaterThanOrEqual(1);
    expect(errors).toContain(a.id);
    expect(await env.prisma.deadlineReminder.count({ where: { deadlineId: a.id } })).toBe(0);
    fail = false;
    const r2 = await s.tick();
    expect(r2.failures).toBe(0);
    expect(await env.prisma.deadlineReminder.count({ where: { deadlineId: a.id } })).toBe(1);
  });

  it('résout les destinataires : utilisateurs actifs, rôles en vigueur, astreinte', async () => {
    const resolver = new PrismaRecipientResolver(() => new Date('2027-01-01T00:00:00Z'));
    await env.prisma.setting.create({
      data: {
        key: 'm4.oncall.recall',
        value: { userIds: [IDS.qa, 'pas-un-uuid'] },
        updatedBy: IDS.qa,
      },
    });
    expect(await resolver.resolve(env.prisma, [{ role: 'pv_head' }])).toEqual([IDS.pvHead]);
    expect(await resolver.resolve(env.prisma, [{ oncall: 'm4.oncall.recall' }])).toEqual([IDS.qa]);
    expect(await resolver.resolve(env.prisma, [{ oncall: 'm4.oncall.none' }])).toEqual([]);
    expect(
      await resolver.resolve(env.prisma, [{ userId: IDS.inactivePvHead }, { owner: true }]),
    ).toEqual([]);
    expect(await resolver.resolve(env.prisma, [])).toEqual([]);
    // Rôle privilégié non approuvé : ignoré.
    await env.prisma.role.create({
      data: {
        code: 'admin_system',
        labelKey: 'core.roles.admin_system',
        privileged: true,
        permissions: [],
      },
    });
    await env.prisma.userRoleAssignment.create({
      data: {
        userId: IDS.executive,
        roleCode: 'admin_system',
        requestedBy: IDS.qa,
        validFrom: new Date('2020-01-01'),
      },
    });
    expect(await resolver.resolve(env.prisma, [{ role: 'admin_system' }])).toEqual([]);
  });
});

describe('aides de destinataires', () => {
  it('substitue le propriétaire et lit les listes d’identifiants', () => {
    expect(substituteOwner([{ owner: true }, { role: 'qa' }], { userId: IDS.owner })).toEqual([
      { userId: IDS.owner },
      { role: 'qa' },
    ]);
    expect(substituteOwner([{ owner: true }], { role: 'pv_head' })).toEqual([{ role: 'pv_head' }]);
    expect(substituteOwner([{ owner: true }], {})).toEqual([]);
    expect(uuidsOf([IDS.qa, 3, 'x'])).toEqual([IDS.qa]);
    expect(uuidsOf({ userIds: [IDS.qa] })).toEqual([IDS.qa]);
    expect(uuidsOf(null)).toEqual([]);
  });
});
