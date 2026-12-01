/**
 * Service de tâches contre PostgreSQL (lot M0-46) : machine à états du §3.3, files par rôle,
 * double vérification (REQ-M0-035), lien avec une échéance, retards, « À faire aujourd'hui »,
 * audit chaîné et outbox dans la même transaction.
 */
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { BiovigilError, type EntityRef, type UUID } from '@biovigil/contracts';
import {
  PrismaTaskService,
  SECOND_PERSON_CHECK_TASK_TYPE,
  TaskTypeRegistry,
} from '../src/index.js';
import {
  actorAuthz,
  contextOf,
  createMigratedDb,
  hasDatabase,
  realAudit,
  realBus,
  syntheticUser,
  type ScratchDb,
} from './helpers.js';

// 2026-12-01 10:00 HE (15:00 UTC).
const NOW = new Date('2026-12-01T15:00:00.000Z');

function entity(): EntityRef {
  return { module: 'm4', type: 'synthetic_recall', id: randomUUID() as UUID };
}

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof BiovigilError) return e.code;
    throw e;
  }
  return 'OK';
}

describe.skipIf(!hasDatabase)('PrismaTaskService (PostgreSQL)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let tasks: PrismaTaskService;
  const u: Record<string, UUID> = {};

  const ctx = (who: string, roles: string[] = [], perms: string[] = []) =>
    contextOf(u[who]!, roles, perms);
  const manager = () => ctx('manager', ['qa'], ['core.task.assign']);

  beforeAll(async () => {
    db = await createMigratedDb('tasks');
    prisma = db.prisma;
    for (const n of ['manager', 'alice', 'bob', 'carol']) u[n] = await syntheticUser(prisma);
    u.inactive = await syntheticUser(prisma, 'deactivated');
    tasks = new PrismaTaskService({
      db: prisma,
      audit: realAudit(),
      events: realBus(prisma),
      authz: actorAuthz,
      now: () => NOW,
    });
  });

  afterAll(async () => {
    await db?.drop();
  });

  const outbox = async (name: string) =>
    prisma.eventOutbox.findMany({ where: { name }, orderBy: { occurredAt: 'asc' } });

  it('REQ-M0-021 : création numérotée, auditée, publiée par l’outbox ; transitions du §3.3', async () => {
    const t = await tasks.create(manager(), {
      type: 'm4.synthetic.follow_up',
      entity: entity(),
      assigneeRole: 'qp_rsd',
      dueAt: '2026-12-01T20:00:00.000Z',
      titleParams: { ref: 'BIO-RCL-2026-000001' },
    });
    expect(t.number).toMatch(/^BIO-TSK-\d{4}-\d{6}$/);
    expect(t).toMatchObject({ status: 'open', assigneeRole: 'qp_rsd', module: 'm4' });
    expect(t.title).toBe('m4.synthetic.follow_up ref=BIO-RCL-2026-000001');
    expect((await outbox('core.task.assigned')).at(-1)?.payload).toMatchObject({
      taskId: t.id,
      assigneeRole: 'qp_rsd',
    });

    // Hors de la file du rôle : refus.
    expect(await code(tasks.claim(ctx('bob', ['pv_specialist']), t.id))).toBe('FORBIDDEN');
    const claimed = await tasks.claim(ctx('alice', ['qp_rsd']), t.id);
    expect(claimed).toMatchObject({ status: 'in_progress', assigneeUserId: u.alice });
    // Déjà prise.
    expect(await code(tasks.claim(ctx('carol', ['qp_rsd']), t.id))).toBe('FORBIDDEN');
    expect(await code(tasks.block(ctx('alice', ['qp_rsd']), t.id, ' '))).toBe('REASON_REQUIRED');
    const blocked = await tasks.block(ctx('alice', ['qp_rsd']), t.id, 'En attente du partenaire');
    expect(blocked.status).toBe('blocked');
    expect(await code(tasks.claim(ctx('alice', ['qp_rsd']), t.id))).toBe('INVALID_STATE');
    const done = await tasks.complete(ctx('alice', ['qp_rsd']), t.id, 'Fait');
    expect(done.status).toBe('done');
    expect(await code(tasks.cancel(manager(), t.id, 'trop tard'))).toBe('INVALID_STATE');

    const row = await prisma.task.findUniqueOrThrow({ where: { id: t.id } });
    expect(row).toMatchObject({
      completedBy: u.alice,
      outcome: 'Fait',
      blockedReason: 'En attente du partenaire',
    });
    const audit = await prisma.auditEvent.findMany({
      where: { entityId: t.id },
      orderBy: { seq: 'asc' },
    });
    expect(audit.map((a) => a.action)).toEqual([
      'create',
      'status_change',
      'status_change',
      'status_change',
    ]);
    expect(audit[2]?.reason).toBe('En attente du partenaire');
    expect(
      (await outbox('core.task.completed')).map((e) => (e.payload as { taskId: string }).taskId),
    ).toContain(t.id);
  });

  it('assignation (core.task.assign), réaffectation à un rôle, annulation motivée', async () => {
    const t = await tasks.create(manager(), { type: 'm4.synthetic.follow_up', entity: entity() });
    expect(t.status).toBe('open');
    expect(await code(tasks.assign(ctx('alice', ['qp_rsd']), t.id, { userId: u.bob! }))).toBe(
      'FORBIDDEN',
    );
    expect(await code(tasks.assign(manager(), t.id, {}))).toBe('VALIDATION');
    expect(await code(tasks.assign(manager(), t.id, { role: 'pas_un_role' }))).toBe('VALIDATION');
    expect(await code(tasks.assign(manager(), t.id, { userId: u.inactive! }))).toBe(
      'INVALID_STATE',
    );
    const a = await tasks.assign(manager(), t.id, { userId: u.bob! }, 'Charge de travail');
    expect(a).toMatchObject({ status: 'in_progress', assigneeUserId: u.bob });
    const back = await tasks.assign(manager(), t.id, { role: 'qa' });
    expect(back).toMatchObject({ status: 'open', assigneeRole: 'qa' });
    expect(back.assigneeUserId).toBeUndefined();
    expect(await code(tasks.cancel(ctx('bob', ['qa']), t.id, 'x'))).toBe('FORBIDDEN');
    expect(await code(tasks.cancel(manager(), t.id, ''))).toBe('REASON_REQUIRED');
    expect((await tasks.cancel(manager(), t.id, 'Doublon')).status).toBe('cancelled');
    expect(await code(tasks.get(ctx('carol', []), t.id))).toBe('FORBIDDEN');
    expect((await tasks.get(manager(), t.id)).status).toBe('cancelled');
    expect(await code(tasks.get(manager(), randomUUID()))).toBe('NOT_FOUND');
    expect(await code(tasks.get(manager(), 'pas-un-uuid'))).toBe('VALIDATION');
  });

  it('REQ-M0-035 : double vérification par une seconde personne', async () => {
    const valueHash = createHash('sha256').update('valeur synthétique').digest('hex');
    const target = entity();
    expect(
      await code(
        tasks.requestSecondPersonCheck(ctx('alice', ['qp_rsd']), {
          entity: target,
          fieldPath: 'lot.quantity',
          valueHash: 'pas-un-hachage',
        }),
      ),
    ).toBe('VALIDATION');
    const check = await tasks.requestSecondPersonCheck(ctx('alice', ['employee', 'qp_rsd']), {
      entity: target,
      fieldPath: 'lot.quantity',
      valueHash,
    });
    expect(check).toMatchObject({
      type: SECOND_PERSON_CHECK_TASK_TYPE,
      assigneeRole: 'qp_rsd',
      priority: 'high',
    });
    // L'auteur de la saisie ne la voit pas, ne peut ni la prendre, ni la recevoir, ni la terminer.
    const mine = await tasks.myQueue(ctx('alice', ['qp_rsd']));
    expect(mine.items.map((i) => i.id)).not.toContain(check.id);
    expect(await code(tasks.claim(ctx('alice', ['qp_rsd']), check.id))).toBe('FORBIDDEN');
    expect(await code(tasks.complete(ctx('alice', ['qp_rsd']), check.id, 'ok'))).toBe('FORBIDDEN');
    expect(await code(tasks.assign(manager(), check.id, { userId: u.alice! }))).toBe('FORBIDDEN');
    expect(await code(tasks.get(ctx('alice', ['qp_rsd']), check.id))).toBe('FORBIDDEN');

    const other = ctx('carol', ['qp_rsd']);
    expect((await tasks.myQueue(other)).items.map((i) => i.id)).toContain(check.id);
    await tasks.claim(other, check.id);
    expect(await code(tasks.complete(other, check.id))).toBe('VALIDATION');
    const done = await tasks.complete(other, check.id, 'Valeur confirmée');
    expect(done.status).toBe('done');
    const verified = await prisma.auditEvent.findFirstOrThrow({
      where: { entityId: check.id, action: 'verify_second_person' },
    });
    expect(verified.actorId).toBe(u.carol);
    expect(verified.after).toMatchObject({
      fieldPath: 'lot.quantity',
      valueHash,
      enteredBy: u.alice,
      verifiedBy: u.carol,
      entity: target,
    });
  });

  it('lien avec une échéance : date plafonnée, résultat obligatoire, échéance close refusée', async () => {
    const dl = await prisma.deadline.create({
      data: {
        ruleCode: 'M4_SYNTHETIC_RULE',
        ruleVersion: 1,
        ruleSnapshot: {},
        module: 'm4',
        entityType: 'synthetic_recall',
        entityId: randomUUID(),
        day0: new Date('2026-11-30T00:00:00Z'),
        dueAt: new Date('2026-12-02T04:59:59.000Z'),
      },
    });
    expect(
      await code(
        tasks.create(manager(), {
          type: 'm4.synthetic.follow_up',
          entity: entity(),
          deadlineId: dl.id as UUID,
          dueAt: '2026-12-05T00:00:00.000Z',
        }),
      ),
    ).toBe('VALIDATION');
    expect(
      await code(
        tasks.create(manager(), {
          type: 'm4.synthetic.follow_up',
          entity: entity(),
          deadlineId: randomUUID() as UUID,
        }),
      ),
    ).toBe('NOT_FOUND');
    const t = await tasks.create(manager(), {
      type: 'm4.synthetic.follow_up',
      entity: entity(),
      deadlineId: dl.id as UUID,
      assigneeUserId: u.bob!,
    });
    expect(t.dueAt).toBe('2026-12-02T04:59:59.000Z');
    expect(t.deadline).toEqual({ id: dl.id, dueAt: '2026-12-02T04:59:59.000Z', status: 'open' });
    expect(await code(tasks.complete(ctx('bob', []), t.id))).toBe('VALIDATION');
    expect((await tasks.complete(ctx('bob', []), t.id, 'Avis transmis')).status).toBe('done');

    const closed = await prisma.deadline.create({
      data: {
        ruleCode: 'M4_SYNTHETIC_RULE',
        ruleVersion: 1,
        ruleSnapshot: {},
        module: 'm4',
        entityType: 'synthetic_recall',
        entityId: randomUUID(),
        day0: new Date('2026-11-30T00:00:00Z'),
        dueAt: new Date('2026-12-02T04:59:59.000Z'),
        status: 'met',
      },
    });
    expect(
      await code(
        tasks.create(manager(), {
          type: 'm4.synthetic.follow_up',
          entity: entity(),
          deadlineId: closed.id as UUID,
        }),
      ),
    ).toBe('INVALID_STATE');
  });

  it("files par rôle, tableau des retards et « À faire aujourd'hui » triés par échéance", async () => {
    const mk = (dueAt: string | undefined, extra: Record<string, unknown> = {}) =>
      tasks.create(manager(), {
        type: 'm1.synthetic.triage',
        entity: entity(),
        ...(dueAt ? { dueAt } : {}),
        ...extra,
      });
    const late = await mk('2026-11-30T12:00:00.000Z', { assigneeRole: 'medical_reviewer' });
    const tonight = await mk('2026-12-02T04:00:00.000Z', {
      assigneeRole: 'medical_reviewer',
      priority: 'critical',
    });
    const tomorrow = await mk('2026-12-02T15:00:00.000Z', { assigneeRole: 'medical_reviewer' });
    const personal = await mk('2026-12-01T18:00:00.000Z', { assigneeUserId: u.carol });
    const undated = await mk(undefined, { assigneeRole: 'medical_reviewer' });

    const me = ctx('carol', ['medical_reviewer']);
    const queue = await tasks.myQueue(me, { module: 'm1' });
    expect(queue.items.map((i) => i.id)).toEqual([
      late.id,
      personal.id,
      tonight.id,
      tomorrow.id,
      undated.id,
    ]);
    const own = await tasks.myQueue(me, { includeRoleQueues: false, module: 'm1' });
    expect(own.items.map((i) => i.id)).toEqual([personal.id]);
    const p1 = await tasks.myQueue(me, { module: 'm1' }, { limit: 2 });
    expect(p1).toMatchObject({ total: 5, nextCursor: '2' });
    const p2 = await tasks.myQueue(me, { module: 'm1' }, { limit: 2, cursor: p1.nextCursor! });
    expect(p2.items.map((i) => i.id)).toEqual([tonight.id, tomorrow.id]);
    expect(await code(tasks.myQueue(me, {}, { cursor: 'abc' }))).toBe('VALIDATION');

    const today = await tasks.today(me, { module: 'm1' });
    expect(today).toMatchObject({
      date: '2026-12-01',
      endOfDay: '2026-12-02T04:59:59Z',
      overdueCount: 1,
    });
    expect(today.page.items.map((i) => i.id)).toEqual([late.id, personal.id, tonight.id]);

    // Un titulaire de core.task.assign voit tous les retards ; les autres, ceux de leur file.
    const all = await tasks.overdue(manager(), { module: 'm1' });
    expect(all.map((i) => i.id)).toEqual([late.id]);
    expect(await tasks.overdue(ctx('bob', ['pv_specialist']), { module: 'm1' })).toEqual([]);
    expect((await tasks.overdue(me)).map((i) => i.id)).toContain(late.id);
  });

  it('types : préfixe contrôlé, type core inconnu refusé, mode strict', async () => {
    expect(await code(tasks.create(manager(), { type: 'core.inconnu', entity: entity() }))).toBe(
      'VALIDATION',
    );
    const strict = new TaskTypeRegistry([
      {
        code: 'm2.synthetic.review',
        module: 'm2',
        titleKey: 'tasks.m2.review',
        requiresOutcome: true,
        defaultRole: 'pv_head',
      },
    ]);
    expect(() => strict.resolve('m2.autre')).toThrow(BiovigilError);
    expect(strict.resolve('m2.synthetic.review')?.defaultRole).toBe('pv_head');
    expect(() =>
      strict.register({ code: 'm3.x', module: 'm2', titleKey: 'k', requiresOutcome: false }),
    ).toThrow(BiovigilError);
  });

  it('une transaction annulée n’écrit ni tâche, ni audit, ni événement', async () => {
    const before = await prisma.task.count();
    const events = await prisma.eventOutbox.count();
    await expect(
      prisma.$transaction(async (tx) => {
        await tasks.create(
          { ...manager(), tx: tx as never },
          {
            type: 'm4.synthetic.follow_up',
            entity: entity(),
            assigneeRole: 'qa',
          },
        );
        throw new Error('annulation synthétique');
      }),
    ).rejects.toThrow('annulation synthétique');
    expect(await prisma.task.count()).toBe(before);
    expect(await prisma.eventOutbox.count()).toBe(events);
  });
});
