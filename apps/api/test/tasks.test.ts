/**
 * Tâches par l'API (lot M0-46) : files par rôle lues en base, « À faire aujourd'hui »,
 * retards, actions et permission `core.task.assign`, audit chaîné et outbox réels (PostgreSQL).
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  errorResponseSchema,
  m0Api,
  pageSchema,
  taskViewSchema,
  type UUID,
} from '@biovigil/contracts';
import { syncRoleCatalog } from '@biovigil/identity/authz';
import { TASK_ENTITY_TYPES, todayTasksResponseSchema } from '@biovigil/tasks';
import { createApiApplication } from '../src/app.module.js';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { loadApiConfig } from '../src/m0-core/core.module/index.js';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import { TasksModule } from '../src/m0-core/tasks/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';
import { realAudit, realBus, userWithRoles } from './support/real-core.js';

// 2026-12-01 10:00 HE.
const T0 = new Date('2026-12-01T15:00:00.000Z');
const taskPage = pageSchema(taskViewSchema);

describe.skipIf(!hasDatabase)('REQ-M0-035 : tâches par l’API (PostgreSQL)', () => {
  let db: ScratchDb;
  let app: NestFastifyApplication;
  const ids: Record<string, UUID> = {};

  beforeAll(async () => {
    db = await createScratchDb('tasks');
    await syncRoleCatalog(db.prisma, new ManifestRegistry());
    ids.qa = await userWithRoles(db.prisma, ['qa']);
    ids.reviewer = await userWithRoles(db.prisma, ['medical_reviewer']);
    ids.reviewer2 = await userWithRoles(db.prisma, ['medical_reviewer']);
    ids.other = await userWithRoles(db.prisma, ['pv_specialist']);
    app = await createApiApplication({
      config: loadApiConfig({ NODE_ENV: 'test', DATABASE_URL: db.url, OIDC_MODE: 'dev-stub' }),
      db: db.prisma,
      services: { audit: realAudit(TASK_ENTITY_TYPES), events: realBus(db.prisma) },
      imports: [TasksModule.forRoot()],
      now: () => T0,
    });
  });

  afterAll(async () => {
    await app?.close();
    await db?.drop();
  });

  // Le jeton déclare tous les rôles : seule la base fait foi (files par rôle comprises).
  const as = (id: UUID) => ({
    authorization: `Bearer ${devStubToken({ sub: id, roles: ['qa', 'pv_head', 'medical_reviewer'] })}`,
    'content-type': 'application/json',
  });
  const call = (method: 'GET' | 'POST', url: string, who: UUID | undefined, payload?: unknown) =>
    app.inject({
      method,
      url: `/api/v1/m0/tasks${url}`,
      headers: who ? as(who) : {},
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
  const entity = () => ({ module: 'm1', type: 'synthetic_case', id: randomUUID() });

  it('création (core.task.assign), file par rôle, prise, fin ; retards et aujourd’hui', async () => {
    expect((await call('GET', '/my', undefined)).statusCode).toBe(401);
    const denied = await call('POST', '', ids.reviewer, {
      type: 'm1.synthetic.triage',
      entity: entity(),
    });
    expect(denied.statusCode).toBe(403);

    const late = await call('POST', '', ids.qa, {
      type: 'm1.synthetic.triage',
      entity: entity(),
      assigneeRole: 'medical_reviewer',
      dueAt: '2026-11-30T15:00:00.000Z',
    });
    expect(late.statusCode).toBe(201);
    const lateTask = taskViewSchema.parse(late.json());
    const tonight = taskViewSchema.parse(
      (
        await call('POST', '', ids.qa, {
          type: 'm1.synthetic.triage',
          entity: entity(),
          assigneeRole: 'medical_reviewer',
          dueAt: '2026-12-01T22:00:00.000Z',
        })
      ).json(),
    );
    const later = taskViewSchema.parse(
      (
        await call('POST', '', ids.qa, {
          type: 'm1.synthetic.triage',
          entity: entity(),
          assigneeRole: 'medical_reviewer',
          dueAt: '2026-12-09T22:00:00.000Z',
        })
      ).json(),
    );

    const mine = taskPage.parse((await call('GET', '/my?module=m1', ids.reviewer)).json());
    expect(mine.items.map((t) => t.id)).toEqual([lateTask.id, tonight.id, later.id]);
    // Rôle absent en base malgré le jeton : file vide.
    const otherQueue = taskPage.parse((await call('GET', '/my', ids.other)).json());
    expect(otherQueue.items).toEqual([]);

    const today = todayTasksResponseSchema.parse(
      (await call('GET', '/today', ids.reviewer)).json(),
    );
    expect(today).toMatchObject({ date: '2026-12-01', overdueCount: 1 });
    expect(today.page.items.map((t) => t.id)).toEqual([lateTask.id, tonight.id]);

    const overdueAll = taskPage.parse((await call('GET', '/overdue', ids.qa)).json());
    expect(overdueAll.items.map((t) => t.id)).toEqual([lateTask.id]);
    expect(taskPage.parse((await call('GET', '/overdue', ids.other)).json()).items).toEqual([]);

    const claimed = await call('POST', `/${lateTask.id}/claim`, ids.reviewer, {});
    expect(claimed.statusCode).toBe(200);
    expect(taskViewSchema.parse(claimed.json())).toMatchObject({
      status: 'in_progress',
      assigneeUserId: ids.reviewer,
    });
    const stolen = await call('POST', `/${lateTask.id}/claim`, ids.reviewer2, {});
    expect(errorResponseSchema.parse(stolen.json()).error.code).toBe('FORBIDDEN');
    const blocked = await call('POST', `/${lateTask.id}/block`, ids.reviewer, {
      reason: 'Information manquante',
    });
    expect(taskViewSchema.parse(blocked.json()).status).toBe('blocked');
    const done = await call('POST', `/${lateTask.id}/complete`, ids.reviewer, { outcome: 'Trié' });
    expect(taskViewSchema.parse(done.json()).status).toBe('done');
    expect(
      taskViewSchema.parse((await call('GET', `/${lateTask.id}`, ids.reviewer)).json()).status,
    ).toBe('done');
    expect((await call('GET', `/${lateTask.id}`, ids.other)).statusCode).toBe(403);

    // Réaffectation (core.task.assign seulement), annulation motivée.
    expect(
      (await call('POST', `/${tonight.id}/assign`, ids.reviewer, { to: { userId: ids.reviewer2 } }))
        .statusCode,
    ).toBe(403);
    expect((await call('POST', `/${tonight.id}/assign`, ids.qa, {})).statusCode).toBe(400);
    const reassigned = await call('POST', `/${tonight.id}/assign`, ids.qa, {
      to: { userId: ids.reviewer2 },
      reason: 'Absence',
    });
    expect(taskViewSchema.parse(reassigned.json()).assigneeUserId).toBe(ids.reviewer2);
    const noReason = await call('POST', `/${later.id}/cancel`, ids.qa, {});
    expect(errorResponseSchema.parse(noReason.json()).error.code).toBe('REASON_REQUIRED');
    const cancelled = await call('POST', `/${later.id}/cancel`, ids.qa, { reason: 'Doublon' });
    expect(taskViewSchema.parse(cancelled.json()).status).toBe('cancelled');

    const events = await db.prisma.eventOutbox.findMany({
      where: { name: { startsWith: 'core.task.' } },
    });
    expect(events.filter((e) => e.name === 'core.task.assigned').length).toBe(5);
    expect(events.filter((e) => e.name === 'core.task.completed').length).toBe(1);
    const audit = await db.prisma.auditEvent.findMany({ where: { entityId: lateTask.id } });
    expect(audit.length).toBe(4);
    expect((await call('GET', '/pas-un-uuid', ids.qa)).statusCode).toBe(400);
    expect(m0Api.M0_ROUTES.some((r) => r.path === '/api/v1/m0/tasks/my')).toBe(true);
  });
});
