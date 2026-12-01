import { describe, expect, it } from 'vitest';
import { PERMISSION_CODE_PATTERN, ROLE_CODES } from '../../src/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';
import {
  M4_PERMISSIONS,
  M4_PERMISSION_CODES,
  M4_ROUTES,
  SUPPLY_EVENTS,
  m4ComplaintCreateBodySchema,
  m4DestructionPerformBodySchema,
  m4HhaDecideBodySchema,
  m4PhysicalCountBodySchema,
  m4RsdIncidentCreateBodySchema,
  m4RsdIncidentQualifyBodySchema,
} from '../../src/m4/index.js';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const ID2 = '01890a5d-ac96-774b-bcce-b302099a8058';
const ID3 = '01890a5d-ac96-774b-bcce-b302099a8059';
const AT = '2027-01-15T14:05:00Z';
const ESIGN = { challengeId: ID, idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln' };

describe('API REST M4 (§7)', () => {
  it('catalogue : 63 routes uniques sous /api/v1/m4, permissions et événements déclarés', () => {
    expect(M4_ROUTES).toHaveLength(63);
    expect(new Set(M4_ROUTES.map((r) => r.operationId)).size).toBe(63);
    expect(new Set(M4_ROUTES.map((r) => `${r.method} ${r.path}`)).size).toBe(63);
    const events = new Set<string>(SUPPLY_EVENTS.map((e) => e.name));
    for (const r of M4_ROUTES) {
      expect(r.module).toBe('m4');
      expect(r.path.startsWith('/api/v1/m4/')).toBe(true);
      expect(M4_PERMISSION_CODES, r.operationId).toContain(r.access);
      for (const e of r.events ?? []) expect(events, r.operationId).toContain(e);
    }
  });

  it('chacun des 40 événements supply.* est émis par au moins une route', () => {
    const emitted = new Set(M4_ROUTES.flatMap((r) => r.events ?? []));
    const notEmittedByRoutes = SUPPLY_EVENTS.map((e) => e.name).filter((n) => !emitted.has(n));
    expect(notEmittedByRoutes).toEqual([]);
  });

  it('permissions : format m4.<ressource>.<action>, rôles RBAC connus, sans doublon', () => {
    expect(new Set(M4_PERMISSION_CODES).size).toBe(M4_PERMISSIONS.length);
    for (const p of M4_PERMISSIONS) {
      expect(p.code).toMatch(PERMISSION_CODE_PATTERN);
      expect(p.code.startsWith('m4.')).toBe(true);
      for (const role of p.defaultRoles) expect(ROLE_CODES).toContain(role);
    }
    const unmask = M4_PERMISSIONS.find((p) => p.code === 'm4.complaint.unmask_pii');
    expect(unmask?.defaultRoles).not.toContain('read_only_auditor');
  });

  it('génère un document OpenAPI', () => {
    const doc = generateOpenApiDocument([...M4_ROUTES], { title: 'M4', version: '0.0.0' });
    expect(Object.keys(doc.paths).every((p) => p.startsWith('/api/v1/m4/'))).toBe(true);
    expect(doc.paths['/api/v1/m4/recalls/{id}/launch']?.post).toBeDefined();
  });
});

describe('schémas des corps M4', () => {
  it('plainte : valide, puis refus d’un champ inconnu et d’une catégorie inconnue', () => {
    const body = {
      receivedAt: AT,
      channel: 'phone',
      reporterType: 'pharmacist',
      productPresentationId: ID,
      category: 'quality_defect',
      description: 'Comprimés effrités (données synthétiques).',
      hasAdverseEvent: false,
    };
    expect(m4ComplaintCreateBodySchema.safeParse(body).success).toBe(true);
    expect(m4ComplaintCreateBodySchema.safeParse({ ...body, extra: 1 }).success).toBe(false);
    expect(m4ComplaintCreateBodySchema.safeParse({ ...body, category: 'bad' }).success).toBe(false);
  });

  it('décision d’ERS : un rappel exige les données du rappel et la classe', () => {
    expect(m4HhaDecideBodySchema.safeParse({ decision: 'no_recall', esign: ESIGN }).success).toBe(
      true,
    );
    expect(
      m4HhaDecideBodySchema.safeParse({ decision: 'recall', proposedClass: 'II', esign: ESIGN })
        .success,
    ).toBe(false);
    expect(m4HhaDecideBodySchema.safeParse({ decision: 'no_recall' }).success).toBe(false);
  });

  it('incident RSD : type undetermined par défaut ; perte explicable exige explication et seuil', () => {
    const r = m4RsdIncidentCreateBodySchema.parse({
      facilityLicenceId: ID,
      knowledgeAt: AT,
      description: 'Écart de stock (synthétique).',
      lines: [{ substanceId: ID2, qtyUnits: 10, qtyBase: '50.000000' }],
    });
    expect(r.type).toBe('undetermined');
    expect(
      m4RsdIncidentQualifyBodySchema.safeParse({ type: 'explained_loss', explanation: 'casse' })
        .success,
    ).toBe(false);
    expect(
      m4RsdIncidentQualifyBodySchema.safeParse({
        type: 'undetermined',
        notApplicable: { justification: 'Aucun stock de Biomed', esign: ESIGN },
      }).success,
    ).toBe(true);
  });

  it('inventaire et destruction : personnes distinctes exigées', () => {
    const count = {
      facilityLicenceId: ID,
      asOf: AT,
      countedByPersonId: ID2,
      verifiedByPersonId: ID2,
      lines: [{ lotId: ID3, location: 'vault', qtyPhysical: 5 }],
      esign: ESIGN,
    };
    expect(m4PhysicalCountBodySchema.safeParse(count).success).toBe(false);
    expect(m4PhysicalCountBodySchema.safeParse({ ...count, verifiedByPersonId: ID3 }).success).toBe(
      true,
    );
    expect(
      m4DestructionPerformBodySchema.safeParse({
        performedAt: AT,
        performerPersonId: ID,
        witness1PersonId: ID,
      }).success,
    ).toBe(false);
    expect(
      m4DestructionPerformBodySchema.safeParse({
        performedAt: AT,
        performerPersonId: ID,
        witness1PersonId: ID2,
        witness2PersonId: ID3,
      }).success,
    ).toBe(true);
  });
});
