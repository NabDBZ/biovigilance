// Conformité des réponses des services de M7 aux schémas des contrats (`M7_ROUTES`).
import { pageSchema } from '@biovigil/contracts';
import * as c from '@biovigil/contracts/m7';
import { describe, expect, it } from 'vitest';
import { signedVersion } from './test-support/fixtures.js';
import { createM7TestBed } from './test-support/setup.js';

const OWNER = '01900000-0000-7000-8000-0000000000d1';
const ok = (
  schema: { safeParse(v: unknown): { success: boolean; error?: unknown } },
  v: unknown,
) => {
  const r = schema.safeParse(JSON.parse(JSON.stringify(v)));
  expect(r.success, JSON.stringify(r.error ?? null).slice(0, 400)).toBe(true);
};

describe('REQ-M7-005 REQ-M7-022 réponses conformes aux contrats M7', () => {
  it('changements, déviations, CAPA, PNF, EFVP, incidents, continuité, dossiers, tableau GVP', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    const change = await t.svc.changes.create(t.as(['pv_specialist']), {
      title: 'x',
      description: 'Changement synthétique',
      reason: 'x',
      category: 'minor',
    });
    ok(c.m7ChangeSchema.omit({ createdAt: true, updatedAt: true } as never).passthrough(), change);
    const dev = await t.svc.deviations.create(qa, {
      planned: false,
      source: 'process',
      description: 'Écart',
      detectedAt: t.clock.now().toISOString(),
      ownerId: OWNER,
    });
    ok(c.m7DeviationSchema.passthrough(), dev);
    const capa = await t.svc.capas.create(qa, {
      sourceType: 'audit',
      sourceId: OWNER,
      actionType: 'preventive',
      description: 'x',
      ownerId: OWNER,
      dueAt: t.clock.now().toISOString(),
      effectivenessCriteria: 'x',
    });
    ok(c.m7CapaSchema.passthrough(), capa);
    await t.svc.sops.loadCatalogue(qa);
    ok(pageSchema(c.m7SopSchema.passthrough()), await t.svc.sops.list(qa));
    const e = await t.svc.efvp.create(qa, {
      trigger: 'new_system',
      subjectRef: 'SYNTH',
      dataCategories: ['health'],
      destinations: [],
    });
    ok(c.m7EfvpSchema, e);
    const { incidentId } = await t.svc.incidents.report(t.as(['employee']), {
      infoDescription: 'a',
      circumstances: 'b',
      awareAt: t.clock.now().toISOString(),
    });
    ok(c.m7IncidentSchema.passthrough(), await t.svc.incidents.get(qa, incidentId));
    const act = await t.svc.continuity.activate(qa, { level: 'N1', reason: 'Test' });
    ok(c.m7ContinuityActivationSchema, act);
    ok(c.m7OfflineKitSchema, await t.svc.continuity.offlineKit(qa));
    ok(pageSchema(c.m7DossierSchema), await t.svc.dossiers.list(qa, {}));
    ok(
      c.m7GvpDashboardSchema,
      await t.svc.dashboards.gvp(qa, { from: '2026-01-01', to: '2026-12-31' }),
    );
    const insp = await t.svc.inspections.create(t.as(['pv_head']), { authority: 'HC_GVP' });
    ok(c.m7InspectionSchema, insp);
    const v = await signedVersion(t);
    ok(
      c.m7SupplierSchema,
      await t.svc.suppliers.create(qa, {
        organizationId: OWNER,
        serviceType: 'hosting',
        agreementDocIds: [v],
      }),
    );
    ok(pageSchema(c.m7ReviewSchema), await t.svc.reviews.list(qa, 'restore_test'));
  });
});
