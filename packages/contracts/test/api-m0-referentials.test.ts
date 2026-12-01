import { describe, expect, it } from 'vitest';
import { CORE_EVENTS, CORE_PERMISSION_CODES, DIN_STATUSES, m0Api } from '../src/index.js';

const R = m0Api.referentials;
const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('API REST M0 — référentiels (M0-42)', () => {
  const routes = R.M0_REFERENTIAL_ROUTES;

  it('routes uniques, distinctes du catalogue, sous /api/v1/m0, permissions et événements connus', () => {
    const all = [...m0Api.M0_ROUTES, ...routes];
    expect(new Set(all.map((r) => r.operationId)).size).toBe(all.length);
    expect(new Set(all.map((r) => `${r.method} ${r.path}`)).size).toBe(all.length);
    const perms = new Set<string>(CORE_PERMISSION_CODES);
    const events = new Set<string>(CORE_EVENTS.map((e) => e.name));
    for (const r of routes) {
      expect(r.path.startsWith('/api/v1/m0/')).toBe(true);
      expect(perms.has(r.access), r.operationId).toBe(true);
      for (const e of r.events ?? []) expect(events.has(e), e).toBe(true);
      const names = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      expect(Object.keys(r.request?.params?.shape ?? {}).sort()).toEqual(names.sort());
    }
  });

  it('transitions du statut du DIN : graphe prudent, `cancelled` terminal', () => {
    expect(R.isDinStatusTransitionAllowed('pending', 'assigned')).toBe(true);
    expect(R.isDinStatusTransitionAllowed('pending', 'marketed')).toBe(false);
    expect(R.isDinStatusTransitionAllowed('marketed', 'dormant')).toBe(true);
    expect(R.isDinStatusTransitionAllowed('dormant', 'marketed')).toBe(true);
    for (const s of DIN_STATUSES) {
      expect(R.isDinStatusTransitionAllowed('cancelled', s)).toBe(false);
      expect(R.isDinStatusTransitionAllowed(s, s)).toBe(false);
      if (s !== 'cancelled') expect(R.isDinStatusTransitionAllowed(s, 'cancelled')).toBe(true);
    }
  });

  it('valide les corps et les filtres', () => {
    expect(R.dinStatusChangeBodySchema.safeParse({ to: 'assigned', din: '99000001' }).success).toBe(
      false,
    );
    expect(
      R.dinStatusChangeBodySchema.safeParse({ to: 'assigned', din: '9900001', reason: 'x' })
        .success,
    ).toBe(false);
    expect(
      R.designationBodySchema.safeParse({
        role: 'qp',
        validFrom: '2026-12-02',
        validTo: '2026-12-01',
      }).success,
    ).toBe(false);
    expect(R.designationBodySchema.safeParse({ role: 'rp', validFrom: '2026-12-01' }).success).toBe(
      true,
    );
    expect(
      R.partnerAgreementBodySchema.safeParse({
        kind: 'sdea',
        documentId: ID,
        effectiveFrom: '2026-01-01',
      }).success,
    ).toBe(true);
    const q = R.referentialListQuerySchema.parse({
      includeDeleted: 'true',
      status: 'active,suspended',
      limit: '5',
    });
    expect(q).toMatchObject({ includeDeleted: true, status: ['active', 'suspended'], limit: 5 });
    expect(R.referentialListQuerySchema.safeParse({ role: 'chef' }).success).toBe(false);
    expect(R.referentialDeleteBodySchema.safeParse({}).success).toBe(false);
  });
});
