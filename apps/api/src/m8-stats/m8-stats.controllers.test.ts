// REQ-M8-006 : contrôleurs REST de M8 assemblés sur le module Nest — résolution, permission de
// chaque route déclarée au catalogue (403/200 par rôle côté services), appel des services.
import 'reflect-metadata';
import type { RequestContext } from '@biovigil/contracts';
import { M8_ROUTES } from '@biovigil/contracts/m8';
import { ROUTE_ACCESS_METADATA, attachRequestContext } from '@biovigil/identity/guard';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import {
  M8_CONTROLLERS,
  M8DefinitionsController,
  M8ExecReportsController,
  M8ExportsController,
  M8QueryController,
  M8SnapshotsController,
} from './m8-stats.controllers.js';
import { M8StatsModule } from './m8-stats.module.js';
import { approveCatalogue, createM8TestBed, proofFor } from './test-support/setup.js';

const F = { from: '2027-01-01', to: '2027-02-28', asOf: '2027-03-01T05:00:00.000Z' };

function req(ctx: RequestContext) {
  const r = {};
  attachRequestContext(r, {
    correlationId: ctx.correlationId,
    locale: ctx.locale,
    receivedAt: '2027-03-01T15:00:00.000Z' as never,
    actor: ctx.actor,
  });
  return r;
}

describe('Contrôleurs REST de M8', () => {
  it('se résolvent et appellent leurs services', async () => {
    const t = createM8TestBed();
    const moduleRef = await Test.createTestingModule({
      imports: [M8StatsModule.forRoot({ platform: t.platform, store: t.store, services: t })],
    }).compile();
    await approveCatalogue(t);
    const qa = t.as('qa');
    const query = moduleRef.get(M8QueryController);
    expect((await query.metrics(req(qa))).items).toHaveLength(32);
    const s = await query.series('KPI-M8-001', F, req(qa));
    expect(s.series[0]!.points.map((p) => p.value)).toEqual([4, 2]);
    expect((await query.products(F, req(qa))).dashboard).toBe('products');
    expect((await query.protocols(F, req(qa))).sections.length).toBeGreaterThan(0);
    expect((await query.compliance(F, req(qa))).sections).toHaveLength(1);
    expect((await query.drilldown('KPI-M8-001', { from: F.from, to: F.to }, req(qa))).module).toBe(
      'm1',
    );

    const exports = moduleRef.get(M8ExportsController);
    const created = await exports.create(
      {
        metrics: ['KPI-M8-001'],
        filters: { ...F, granularity: 'month' },
        format: 'csv',
        audience: 'internal',
        locale: 'en',
      },
      req(qa),
    );
    const sent: { headers: Record<string, string>; body?: Buffer } = { headers: {} };
    const reply = {
      header: (k: string, v: string) => ((sent.headers[k] = v), reply),
      send: (b: Buffer) => ((sent.body = b), undefined),
    };
    await exports.file({ id: created.exportId }, req(qa), reply);
    expect(sent.headers['content-type']).toContain('text/csv');
    expect(sent.headers['cache-control']).toBe('no-store');
    expect(sent.body!.toString()).toContain('KPI-M8-001');

    const ra = t.as('regulatory_affairs');
    const snaps = moduleRef.get(M8SnapshotsController);
    const snap = await snaps.create(
      {
        title: 'SYNTH',
        kind: 'adhoc',
        metrics: ['KPI-M8-001'],
        filters: { ...F, granularity: 'month' },
        audience: 'internal',
      },
      req(ra),
    );
    expect((await snaps.freeze({ id: snap.id }, req(ra))).status).toBe('frozen');
    expect((await snaps.submit({ id: snap.id }, req(ra))).status).toBe('in_review');
    const ch = await snaps.signChallenge({ id: snap.id }, req(qa));
    const signed = await snaps.sign(
      { id: snap.id },
      { esign: proofFor(t, qa, ch.challengeId) },
      req(qa),
    );
    expect(signed.status).toBe('signed');
    expect((await snaps.list(req(qa))).items).toHaveLength(1);
    expect((await snaps.get({ id: snap.id }, req(qa))).id).toBe(snap.id);

    const reports = moduleRef.get(M8ExecReportsController);
    expect((await reports.list(req(qa))).items).toEqual([]);

    const defs = moduleRef.get(M8DefinitionsController);
    const d = await defs.draft(
      {
        code: 'KPI-M8-001',
        title: { fr: 'a b', en: 'a b' },
        formula: { fr: 'f g', en: 'f g' },
        exclusions: { fr: 'e x', en: 'e x' },
      },
      req(t.as('pv_head')),
    );
    expect(d.status).toBe('draft');
  });

  it('chaque route déclarée au catalogue a son contrôleur et porte la permission du catalogue', () => {
    const declared = new Map<string, string>();
    for (const c of M8_CONTROLLERS) {
      const base = (Reflect.getMetadata('path', c) as string).replace(/^api\/v1\/m8\/?/, '');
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
        declared.set(
          `${verb} ${full}`,
          (Reflect.getMetadata(ROUTE_ACCESS_METADATA, fn) as string | undefined) ?? '',
        );
      }
    }
    for (const r of M8_ROUTES) {
      const key = `${r.method} ${r.path.replace('/api/v1/m8', '')}`;
      expect(declared.get(key), key).toBe(r.access);
    }
    expect(declared.size).toBe(M8_ROUTES.length);
  });

  it('403 par rôle : executive_reader ne peut ni exporter, ni passer au détail, ni créer un instantané', async () => {
    const t = createM8TestBed();
    const exec = t.as('executive_reader');
    expect(await t.platform.authz.can(exec, 'm8.dashboard.read')).toBe(true);
    for (const p of [
      'm8.drilldown.read',
      'm8.export.internal',
      'm8.export.external',
      'm8.snapshot.manage',
      'm8.snapshot.sign',
      'm8.definition.author',
    ]) {
      expect(await t.platform.authz.can(exec, p), p).toBe(false);
    }
    expect(await t.platform.authz.can(exec, 'm8.exec_report.read')).toBe(true);
    expect(await t.platform.authz.can(t.as('employee'), 'm8.dashboard.read')).toBe(false);
  });
});
