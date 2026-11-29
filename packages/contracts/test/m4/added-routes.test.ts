import { describe, expect, it } from 'vitest';
import { generateOpenApiDocument } from '../../src/openapi.js';
import {
  M4_ADDED_ROUTES,
  M4_PERMISSION_CODES,
  M4_ROUTES,
  m4DestructionDeclarationBodySchema,
  m4DestructionRequestBodySchema,
  m4RsdIncidentQualifyBodySchema,
} from '../../src/m4/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const ESIGN = { challengeId: ID, idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln' };

describe('API REST M4 — routes ajoutées (décision 2026-11-29-m4-routes-ajoutees)', () => {
  it('44 routes uniques avec le catalogue, sous /api/v1/m4, permissions connues', () => {
    expect(M4_ADDED_ROUTES).toHaveLength(44);
    const all = [...M4_ROUTES, ...M4_ADDED_ROUTES];
    expect(new Set(all.map((r) => r.operationId)).size).toBe(all.length);
    expect(new Set(all.map((r) => `${r.method} ${r.path}`)).size).toBe(all.length);
    const access = new Set<string>([...M4_PERMISSION_CODES, 'public', 'session']);
    for (const r of M4_ADDED_ROUTES) {
      expect(r.path.startsWith('/api/v1/m4/')).toBe(true);
      expect(access.has(r.access), r.operationId).toBe(true);
    }
    // Seul l'accusé par lien unique est public.
    expect(M4_ADDED_ROUTES.filter((r) => r.access === 'public').map((r) => r.path)).toEqual([
      '/api/v1/m4/recall-acks/{token}',
    ]);
  });

  it('génère un document OpenAPI avec le catalogue', () => {
    const doc = generateOpenApiDocument([...M4_ROUTES, ...M4_ADDED_ROUTES], {
      title: 'M4',
      version: '0.0.0',
    }) as unknown as { paths: Record<string, Record<string, unknown>> };
    expect(doc.paths['/api/v1/m4/work-items']?.get).toBeDefined();
    expect(doc.paths['/api/v1/m4/recalls/{id}/{action}/challenge']?.post).toBeDefined();
  });

  it('champs ajoutés : operationQtyUnits, signerPersonId, wetInkAttachmentId', () => {
    expect(
      m4RsdIncidentQualifyBodySchema.safeParse({
        type: 'explained_loss',
        explanation: 'Évaporation (synthétique)',
        thresholdId: ID,
        operationQtyUnits: 1000,
      }).success,
    ).toBe(true);
    expect(
      m4RsdIncidentQualifyBodySchema.safeParse({ type: 'theft', operationQtyUnits: 0 }).success,
    ).toBe(false);
    expect(
      m4DestructionRequestBodySchema.safeParse({
        requestDocVersionId: ID,
        signerPersonId: ID,
        esign: ESIGN,
      }).success,
    ).toBe(true);
    expect(
      m4DestructionDeclarationBodySchema.safeParse({
        declarationDocVersionId: ID,
        wetInkAttachmentId: ID,
        esign: ESIGN,
      }).success,
    ).toBe(true);
  });
});
