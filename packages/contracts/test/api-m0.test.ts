import { describe, expect, it } from 'vitest';
import { CORE_EVENTS, CORE_PERMISSION_CODES, m0Api } from '../src/index.js';
import { generateM0OpenApiDocument } from '../src/openapi.js';

const SPECIAL_ACCESS = ['public', 'session', 'internal', 'service_account', 'esign.by_meaning'];
const ID = '01890a5d-ac96-774b-bcce-b302099a8057';

describe('API REST M0', () => {
  const routes = m0Api.M0_ROUTES;

  it('identifiants d’opération et couples méthode/chemin uniques', () => {
    const ops = routes.map((r) => r.operationId);
    expect(new Set(ops).size).toBe(ops.length);
    const keys = routes.map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('chaque route est sous /api/v1/m0 et exige une permission connue ou un accès spécial', () => {
    const known = new Set<string>([...CORE_PERMISSION_CODES, ...SPECIAL_ACCESS]);
    for (const r of routes) {
      expect(r.path.startsWith('/api/v1/m0/')).toBe(true);
      expect(known.has(r.access), `${r.operationId}: ${r.access}`).toBe(true);
    }
  });

  it('les paramètres de chemin sont déclarés', () => {
    for (const r of routes) {
      const names = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const declared = Object.keys(r.request?.params?.shape ?? {});
      expect(declared.sort(), r.operationId).toEqual(names.sort());
    }
  });

  it('M0 ne publie que des événements core.*', () => {
    for (const r of routes)
      for (const e of r.events ?? []) expect(e.startsWith('core.')).toBe(true);
  });

  it('chaque événement publié par un endpoint a son schéma dans events/core.ts', () => {
    const names = new Set<string>(CORE_EVENTS.map((e) => e.name));
    for (const r of routes) for (const e of r.events ?? []) expect(names.has(e), e).toBe(true);
  });

  it('génère le document OpenAPI complet', () => {
    const doc = generateM0OpenApiDocument('0.1.0-rc.1');
    expect(doc.openapi).toBe('3.0.3');
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(routes.length);
  });

  it('valide quelques corps et chaînes de requête', () => {
    expect(m0Api.reasonBodySchema.safeParse({ reason: '' }).success).toBe(false);
    expect(
      m0Api.roleAssignmentRequestBodySchema.safeParse({
        userId: ID,
        roleCode: 'qa',
        reason: 'Nomination',
      }).success,
    ).toBe(true);
    expect(
      m0Api.roleAssignmentRequestBodySchema.safeParse({ userId: ID, roleCode: 'root', reason: 'x' })
        .success,
    ).toBe(false);
    const q = m0Api.auditEventsQuerySchema.parse({ actions: 'update,sign', limit: '20' });
    expect(q.actions).toEqual(['update', 'sign']);
    expect(q.limit).toBe(20);
    expect(m0Api.auditEventsQuerySchema.safeParse({ actions: 'update,drop' }).success).toBe(false);
    expect(m0Api.legalHoldBodySchema.safeParse({ scope: {}, reason: 'Litige' }).success).toBe(
      false,
    );
    expect(
      m0Api.inspectionSessionBodySchema.safeParse({
        authority: 'Santé Canada',
        inspectorUserIds: [ID],
        startsAt: '2026-12-02T13:00:00Z',
        endsAt: '2026-12-01T13:00:00Z',
      }).success,
    ).toBe(false);
    expect(
      m0Api.piiUnmaskBodySchema.safeParse({
        entity: { module: 'm1', type: 'icsr_case', id: ID },
        paths: ['patient.initials'],
        reasonCode: 'medical_review',
      }).success,
    ).toBe(true);
    expect(m0Api.tasksQuerySchema.parse({ includeRoleQueues: 'true' }).includeRoleQueues).toBe(
      true,
    );
  });
});
