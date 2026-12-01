/**
 * Module Nest autonome des échéances (`@biovigil/deadlines/nest`) : permissions, validation
 * Zod des entrées, dérogation transactionnelle, aperçu, jours fériés. Données synthétiques.
 */
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  DeadlineHolidaysController,
  DeadlinesController,
  DeadlinesHttpModule,
} from '../../src/service/http/index.js';
import {
  IDS,
  context,
  createEnv,
  createMigratedDb,
  hasDatabase,
  rejection,
  seedPeople,
  seedSignature,
  type Env,
  type ScratchDb,
} from './helpers.js';

describe.skipIf(!hasDatabase)('DeadlinesHttpModule', () => {
  let db: ScratchDb;
  let env: Env;
  let controller: DeadlinesController;
  let holidays: DeadlineHolidaysController;
  const req = (ctx: RequestContext) => ({ ctx });

  beforeAll(async () => {
    db = await createMigratedDb('http');
    env = createEnv(db.url);
    await seedPeople(env.prisma);
    const moduleRef = await Test.createTestingModule({
      imports: [
        DeadlinesHttpModule.forRoot({
          prisma: env.prisma,
          service: env.service,
          context: (r) => (r as { ctx: RequestContext }).ctx,
        }),
      ],
    }).compile();
    controller = moduleRef.get(DeadlinesController);
    holidays = moduleRef.get(DeadlineHolidaysController);
  });

  afterAll(async () => {
    await env?.prisma.$disconnect();
    await db?.drop();
  });

  it('liste, détail, dérogation et contrôle des permissions', async () => {
    const view = await env.inTx(context(), (ctx) =>
      env.service.forModule('m1').schedule(ctx, {
        rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
        entity: { module: 'm1', type: 'icsr_case', id: randomUUID() as UUID },
        day0: '2027-03-01',
        day0Evidence: { note: 'jour 0 synthétique' },
      }),
    );
    const reader = context(IDS.qa, ['core.deadline.read']);
    const page = await controller.list(req(reader), { status: 'open,missed', limit: '10' });
    expect(page.items.map((d) => d.id)).toContain(view.id);
    expect((await rejection(controller.list(req(reader), { status: 'nope' }))).code).toBe(
      'VALIDATION',
    );
    expect((await controller.get(req(reader), view.id)).id).toBe(view.id);
    expect((await rejection(controller.list(req(context(IDS.qa, [])), {}))).code).toBe('FORBIDDEN');

    const pvHead = context(IDS.pvHead, ['core.deadline.read', 'core.deadline.waive'], ['pv_head']);
    const sig = await seedSignature(env.prisma, IDS.pvHead);
    expect(
      (
        await rejection(
          controller.waive(req(reader), view.id, { justification: 'x', signatureId: sig }),
        )
      ).code,
    ).toBe('FORBIDDEN');
    expect(
      (await rejection(controller.waive(req(pvHead), view.id, { justification: 'x' }))).code,
    ).toBe('VALIDATION');
    const waived = await controller.waive(req(pvHead), view.id, {
      justification: 'déclassement (synthétique)',
      signatureId: sig,
    });
    expect(waived.status).toBe('waived');
  });

  it('règles, aperçu et jours fériés', async () => {
    const reader = context(IDS.qa, ['core.deadline.read']);
    expect(
      controller.rules(req(reader)).some((r) => r.code === 'M1_HC_SERIOUS_DOMESTIC_ADR_15D'),
    ).toBe(true);
    const preview = await controller.preview(req(reader), {
      rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
      day0: '2027-06-09',
    });
    expect(preview).toEqual({
      dueAt: '2027-06-25T03:59:59Z',
      reminders: [
        { label: 'J-5', at: '2027-06-19T12:00:00Z' },
        { label: 'J-2', at: '2027-06-22T12:00:00Z' },
        { label: 'J0', at: '2027-06-24T12:00:00Z' },
      ],
    });
    expect((await rejection(controller.preview(req(reader), { rule: 'bad' }))).code).toBe(
      'VALIDATION',
    );

    const admin = context(IDS.executive, ['core.holiday.manage']);
    expect((await rejection(holidays.holidays(req(reader), {}))).code).toBe('FORBIDDEN');
    const created = await holidays.proposeHoliday(req(admin), {
      calendar: 'CA_FED',
      date: '2027-07-01',
      nameFr: 'Fête du Canada',
      nameEn: 'Canada Day',
      sourceUrl: 'https://exemple.test/feries',
    });
    expect(created.changeRequestId).toBeDefined();
    expect(await holidays.holidays(req(admin), { calendar: 'CA_FED', year: '2027' })).toEqual([]);
  });
});

describe('DeadlinesHttpModule sans jours fériés', () => {
  it('ne monte pas `/holidays` avec `holidays: false` (doublon des référentiels de l’API)', () => {
    const mod = DeadlinesHttpModule.forRoot({
      prisma: {} as never,
      service: {} as never,
      context: () => ({}) as never,
      holidays: false,
    });
    expect(mod.controllers).toEqual([DeadlinesController]);
  });
});
