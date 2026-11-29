// Contrôleurs REST de M5 assemblés sur le module Nest : résolution, permission de chaque route
// déclarée au catalogue, appel des services. Données synthétiques.
import 'reflect-metadata';
import type { RequestContext } from '@biovigil/contracts';
import { M5_ROUTES } from '@biovigil/contracts/m5';
import { ROUTE_ACCESS_METADATA, attachRequestContext } from '@biovigil/identity/guard';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import {
  M5_CONTROLLERS,
  M5AuthorizationsController,
  M5DashboardController,
  M5ReportingController,
  M5TimelineController,
} from './m5-regwatch.controllers.js';
import { M5RegwatchModule } from './m5-regwatch.module.js';
import { createM5TestBed } from './test-support/setup.js';
import { m5Module } from '../modules/m5.js';

function req(ctx: RequestContext) {
  const r = {};
  attachRequestContext(r, {
    correlationId: ctx.correlationId,
    locale: ctx.locale,
    receivedAt: '2027-01-15T15:00:00.000Z' as never,
    actor: ctx.actor,
  });
  return r;
}

const reply = { status: () => reply, header: () => reply };

describe('Contrôleurs REST de M5', () => {
  it('se résolvent et appellent leurs services (D6)', async () => {
    const t = createM5TestBed('2027-01-15T15:00:00Z');
    const moduleRef = await Test.createTestingModule({
      imports: [
        M5RegwatchModule.forRoot({
          platform: t.platform,
          store: t.store,
          options: { biomedOrganizationId: t.core.ctx.actor.id },
          services: t,
        }),
      ],
    }).compile();
    const ra = t.as('regulatory_affairs');
    await t.seedReference();
    await t.baselineImport.importScenarioD(ra);
    const timeline = moduleRef.get(M5TimelineController);
    const baselines = await timeline.baselines({ scenario: 'D' }, req(ra));
    expect(baselines).toHaveLength(1);
    const ms = await timeline.milestones({ id: baselines[0]!.id }, req(t.as('executive_reader')));
    expect(ms).toHaveLength(25);
    const d15 = ms.find((m: { planCode: string }) => m.planCode === 'D15')!;
    await timeline.patch(
      { id: d15.id },
      { forecastEndDate: '2029-01-31', reason: 'SYNTH' },
      req(ra),
    );
    const reporting = moduleRef.get(M5ReportingController);
    const runs = await reporting.runs(req(ra));
    expect(runs.total).toBeGreaterThan(0);
    const dash = await moduleRef
      .get(M5DashboardController)
      .dashboard({ scenario: 'D' }, req(t.as('executive_reader')));
    expect(dash.nextMilestones).toBeDefined();
    const auths = await moduleRef.get(M5AuthorizationsController).list({}, req(ra));
    expect(auths.total).toBe(0);
    const r = await reporting.generate({ period: '2027-01' }, req(ra), reply);
    expect(r.status).toBe('draft');
  });

  it('chaque route déclarée au catalogue porte la permission du catalogue', () => {
    const declared = new Map<string, string>();
    for (const c of M5_CONTROLLERS) {
      const base = (Reflect.getMetadata('path', c) as string).replace(/^api\/v1\/m5\/?/, '');
      for (const name of Object.getOwnPropertyNames(c.prototype)) {
        if (name === 'constructor') continue;
        const fn = (c.prototype as unknown as Record<string, unknown>)[name] as object;
        const path = Reflect.getMetadata('path', fn) as string | undefined;
        const method = Reflect.getMetadata('method', fn) as number | undefined;
        if (path === undefined || method === undefined) continue;
        const full = `/${[base, path].filter((x) => x && x !== '/').join('/')}`.replace(
          /:(\w+)/g,
          '{$1}',
        );
        const verb = ['get', 'post', 'put', 'delete', 'patch'][method] ?? '?';
        const access = Reflect.getMetadata(ROUTE_ACCESS_METADATA, fn) as string | undefined;
        declared.set(`${verb} ${full}`, access ?? '');
      }
    }
    let matched = 0;
    for (const r of M5_ROUTES) {
      const key = `${r.method} ${r.path.replace('/api/v1/m5', '').replace('{kind}', '{kind}')}`;
      const got = declared.get(key);
      if (got === undefined) continue;
      matched += 1;
      expect({ key, got }).toEqual({ key, got: r.access });
    }
    expect(matched).toBeGreaterThanOrEqual(20);
  });

  it('fabrique du registre : montage complet si la plateforme est montée, manifeste seul sinon', () => {
    const warnings: string[] = [];
    const warn = (m: string) => warnings.push(m);
    const off = m5Module({ warn, platformMounted: false, env: {} } as never);
    expect(off?.manifest.module).toBe('m5');
    expect(off?.nestModule).toBeUndefined();
    const on = m5Module({ warn, platformMounted: true, env: {}, db: {} } as never);
    expect(on?.nestModule).toBeDefined();
    expect(on?.routes).toBe(M5_ROUTES);
    expect(on?.manifest.permissions.some((p) => 'conditionalRoles' in p)).toBe(true);
  });

  it('montage réel : contrôleurs résolus sur les jetons du socle (services facultatifs absents)', async () => {
    const t = createM5TestBed('2027-01-15T15:00:00Z');
    const { CORE_SERVICE_TOKENS: T } = await import('@biovigil/contracts');
    const { Global, Module } = await import('@nestjs/common');
    const values: Record<string, unknown> = {
      [T.clock]: t.platform.clock,
      [T.transactions]: t.platform.transactions,
      [T.audit]: t.platform.audit,
      [T.events]: { forModule: () => t.platform.events },
      [T.authz]: t.platform.authz,
      [T.deadlines]: { forModule: () => t.platform.deadlines },
      [T.storage]: t.platform.storage,
      [T.settings]: t.platform.settings,
      [T.pii]: t.platform.pii,
      [T.searchRecords]: t.platform.searchRecords,
    };
    const providers = Object.entries(values).map(([provide, useValue]) => ({ provide, useValue }));
    @Global()
    @Module({ providers, exports: providers.map((p) => p.provide) })
    class FakeTokens {}
    const { M5MountModule } = await import('../modules/m5.js');
    const moduleRef = await Test.createTestingModule({
      imports: [
        FakeTokens,
        M5MountModule.forRoot({ db: {}, biomedOrganizationId: t.core.ctx.actor.id }),
      ],
    }).compile();
    await moduleRef.init();
    expect(moduleRef.get(M5DashboardController)).toBeDefined();
    await moduleRef.close();
  });
});
