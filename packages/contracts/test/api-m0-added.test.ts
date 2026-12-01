import { describe, expect, it } from 'vitest';
import { CORE_EVENTS, CORE_PERMISSION_CODES, m0Api } from '../src/index.js';
import { generateOpenApiDocument } from '../src/openapi.js';

describe('API REST M0 — endpoints ajoutés (M0-25, M0-42, M0-46)', () => {
  const added = m0Api.M0_ADDED_ROUTES;

  it('uniques avec le catalogue, sous /api/v1/m0, accès et événements connus', () => {
    const all = [...m0Api.M0_ROUTES, ...added];
    expect(new Set(all.map((r) => r.operationId)).size).toBe(all.length);
    expect(new Set(all.map((r) => `${r.method} ${r.path}`)).size).toBe(all.length);
    const access = new Set<string>([...CORE_PERMISSION_CODES, 'session']);
    const events = new Set<string>(CORE_EVENTS.map((e) => e.name));
    for (const r of added) {
      expect(r.path.startsWith('/api/v1/m0/')).toBe(true);
      expect(access.has(r.access), r.operationId).toBe(true);
      for (const e of r.events ?? []) expect(events.has(e), e).toBe(true);
    }
    expect(added.map((r) => r.operationId)).toEqual(
      expect.arrayContaining([
        'todayTasks',
        'createTask',
        'completeEsignReauth',
        'getQaIndicators',
      ]),
    );
  });

  it('génère un document OpenAPI avec le catalogue', () => {
    const doc = generateOpenApiDocument([...m0Api.M0_ROUTES, ...added], {
      title: 'BioVigil',
      version: '0.0.0',
    }) as unknown as { paths: Record<string, unknown> };
    expect(doc.paths['/api/v1/m0/tasks/today']).toBeDefined();
    expect(doc.paths['/api/v1/m0/qa-indicators']).toBeDefined();
    expect(doc.paths['/api/v1/m0/esign/reauth/complete']).toBeDefined();
  });

  it('valide la réponse de réauthentification et la file du jour', () => {
    expect(
      m0Api.reauthCompleteResponseSchema.safeParse({
        purpose: 'declaration',
        reauthenticatedUntil: '2026-12-01T15:00:00.000Z',
      }).success,
    ).toBe(true);
    expect(
      m0Api.reauthCompleteResponseSchema.safeParse({ purpose: 'signature', idToken: 'x' }).success,
    ).toBe(false);
    expect(Object.keys(m0Api.todayTasksQuerySchema.shape)).not.toContain('status');
  });
});
