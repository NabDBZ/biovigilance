/**
 * Matrice rôle × permission de M0 (M0 §4.2, 04 §5.1) sur la base : chaque rôle des 11 rôles RBAC
 * est attribué à un utilisateur synthétique, puis chaque permission de M0 est testée.
 * Matrice transcrite indépendamment du catalogue des contrats : Y = ✔, C = ◐, - = refusé.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CORE_PERMISSIONS,
  CORE_PERMISSION_CODES,
  ROLE_CODES,
  type JsonValue,
  type RequestContext,
  type RoleCode,
  type UUID,
} from '@biovigil/contracts';
import { ENDPOINT_CHECK } from './attributes.js';
import { ROLE_CONDITIONS } from './core-policies.js';
import { PrismaAuthzService } from './prisma-authz.service.js';
import { PermissionCatalog, syncRoleCatalog } from './role-catalog.js';
import { T0, createUser } from './test-support/fixtures.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './test-support/scratch-db.js';

// Colonnes : admin_system pv_head pv_specialist qp_rsd qa regulatory_affairs medical_reviewer
//            read_only_auditor employee privacy_officer executive_reader
const COLUMNS: RoleCode[] = [
  'admin_system',
  'pv_head',
  'pv_specialist',
  'qp_rsd',
  'qa',
  'regulatory_affairs',
  'medical_reviewer',
  'read_only_auditor',
  'employee',
  'privacy_officer',
  'executive_reader',
];

const MATRIX: Record<string, string> = {
  'core.user.manage': '            Y - - - - - - -  - - -',
  'core.role.assign': '            Y C - C Y - - -  - - -',
  'core.role.approve': '           - C - - Y - - -  - - -',
  'core.access.report': '          Y Y - Y Y - - Y  - - -',
  'core.audit.read': '             C Y C C Y C C Y  - C -',
  'core.audit.export': '           - Y - Y Y - - Y  - - -',
  'core.audit.verify_chain': '     Y - - - Y - - Y  - - -',
  'core.pii.unmask': '             - Y Y - C - Y C  - C -',
  'core.document.read': '          C Y Y Y Y Y Y C  - - -',
  'core.document.create': '        - Y Y Y Y Y Y -  - - -',
  'core.document.edit': '          - Y Y Y Y Y Y -  - - -',
  'core.document.review': '        - Y Y Y Y Y Y -  - - -',
  'core.document.approve': '       - Y - Y Y C C -  - - -',
  'core.document.export': '        - Y Y Y Y Y Y C  - - -',
  'core.document.retire': '        - C - C Y - - -  - - -',
  'core.legal_hold.manage': '      - Y - Y Y - - -  - - -',
  'core.disposal.request': '       - Y - Y Y Y - -  - - -',
  'core.disposal.approve': '       - Y - Y Y - - -  - - -',
  'core.template.manage': '        - Y - Y Y Y - -  - - -',
  'core.import.run': '             - Y Y Y Y Y - -  - - -',
  'core.import.review': '          - Y - Y Y Y - -  - - -',
  'core.search.use': '             C Y Y Y Y Y Y Y  - - C',
  'core.referential.read': '       Y Y Y Y Y Y Y Y  - - Y',
  'core.referential.write': '      - C - C Y Y - -  - - -',
  'core.deadline.read': '          Y Y Y Y Y Y Y Y  - - Y',
  'core.deadline.waive': '         - Y - C Y - - -  - - -',
  'core.task.assign': '            - Y - Y Y Y - -  - - -',
  'core.settings.propose': '       Y - - - - - - -  - - -',
  'core.settings.approve': '       - Y - C Y - - -  - - -',
  'core.flags.propose': '          Y - - - - - - -  - - -',
  'core.flags.approve': '          - Y - - Y - - -  - - -',
  'core.holiday.manage': '         Y - - - Y - - -  - - -',
  'core.system.info': '            Y - - - Y - - Y  - - -',
  'core.inspection.manage': '      - Y - Y Y - - -  - - -',
  'core.transfer_authorization.manage': '- C - - Y - - -  - Y -',
  // Permission technique du compte de service M8 (agrégats sans PII) : aucun rôle humain.
  'core.aggregate.read': '            - - - - - - - -  - - -',
};

function expected(permission: string, role: RoleCode): 'Y' | 'C' | '-' {
  const cells = MATRIX[permission]!.trim().split(/\s+/);
  return cells[COLUMNS.indexOf(role)] as 'Y' | 'C' | '-';
}

/** Attributs neutres (aucune condition ◐ satisfaite, exigences transversales remplies). */
const NEUTRAL: Record<string, Record<string, JsonValue>> = {
  'core.pii.unmask': { reasonCode: 'case_follow_up' },
};

/** Attributs qui satisfont la condition ◐ d'un rôle. */
const SATISFY: Record<string, Partial<Record<RoleCode, Record<string, JsonValue>>>> = {
  'core.role.assign': { pv_head: { roleCode: 'pv_specialist' }, qp_rsd: { roleCode: 'qp_rsd' } },
  'core.role.approve': { pv_head: { roleCode: 'qa' } },
  'core.audit.read': {
    admin_system: { includePii: false },
    qp_rsd: { domain: 'rsd' },
    privacy_officer: { domain: 'privacy_incident' },
  },
  'core.pii.unmask': {
    qa: { purpose: 'investigation' },
    privacy_officer: { purpose: 'investigation' },
    read_only_auditor: { writtenRequestApprovedBy: '019acb00-0000-7000-8000-00000000beef' },
  },
  'core.document.read': {
    admin_system: { view: 'metadata' },
    read_only_auditor: { confidentiality: 'confidential' },
  },
  'core.document.approve': {
    regulatory_affairs: { domain: 'regulatory' },
    medical_reviewer: { domain: 'medical_assessment' },
  },
  'core.document.export': { read_only_auditor: { format: 'pdfa', versionSigned: true } },
  'core.document.retire': {
    pv_head: { qaApprovedBy: '019acb00-0000-7000-8000-00000000beef' },
    qp_rsd: { qaApprovedBy: '019acb00-0000-7000-8000-00000000beef' },
  },
  'core.search.use': {
    admin_system: { view: 'metadata' },
    executive_reader: { confidentiality: 'internal', signedOnly: true },
  },
  'core.referential.write': {
    pv_head: { referentialKind: 'person', domain: 'pv' },
    qp_rsd: { referentialKind: 'substance' },
  },
  'core.deadline.waive': { qp_rsd: { domain: 'rsd' } },
  'core.settings.approve': { qp_rsd: { domain: 'rsd' } },
  'core.transfer_authorization.manage': { pv_head: { action: 'propose' } },
};

describe('catalogue des conditions ◐', () => {
  it('chaque rôle conditionnel des contrats a une condition décrite', () => {
    for (const p of CORE_PERMISSIONS) {
      for (const role of p.conditionalRoles ?? []) {
        expect(ROLE_CONDITIONS[p.code]?.[role], `${p.code} / ${role}`).toBeTypeOf('function');
      }
    }
  });

  it('la matrice transcrite couvre toutes les permissions et les 11 rôles', () => {
    expect(Object.keys(MATRIX).sort()).toEqual([...CORE_PERMISSION_CODES].sort());
    expect([...COLUMNS].sort()).toEqual([...ROLE_CODES].sort());
    for (const line of Object.values(MATRIX)) expect(line.trim().split(/\s+/)).toHaveLength(11);
  });
});

describe.skipIf(!hasDatabase)(
  'REQ-M0-011 REQ-M0-016 : matrice rôle × permission (§4.2) sur la base',
  () => {
    let db: ScratchDb;
    let authz: PrismaAuthzService;
    const users = new Map<RoleCode, string>();

    beforeAll(async () => {
      db = await createScratchDb('matrix');
      const catalog = new PermissionCatalog();
      await syncRoleCatalog(db.prisma, catalog);
      authz = new PrismaAuthzService({ db: db.prisma, catalog, now: () => T0 });
      for (const role of ROLE_CODES) {
        users.set(
          role,
          await createUser(db.prisma, {
            roles: [role],
            ...(role === 'read_only_auditor'
              ? { accessExpiresAt: new Date('2026-12-20T00:00:00.000Z') }
              : {}),
          }),
        );
      }
    });

    afterAll(async () => {
      await db?.drop();
    });

    const ctx = (role: RoleCode): RequestContext => ({
      actor: { kind: 'user', id: users.get(role) as UUID, roles: [], permissions: new Set() },
      locale: 'fr',
      correlationId: `matrix-${role}`,
    });

    for (const permission of CORE_PERMISSION_CODES) {
      for (const role of COLUMNS) {
        const want = expected(permission, role);
        it(`${permission} × ${role} = ${want}`, async () => {
          const c = ctx(role);
          const atEndpoint = await authz.can(c, permission, ENDPOINT_CHECK);
          const neutral = await authz.can(c, permission, { attributes: NEUTRAL[permission] ?? {} });
          if (want === '-') {
            expect(atEndpoint).toBe(false);
            expect(neutral).toBe(false);
          } else if (want === 'Y') {
            expect(atEndpoint).toBe(true);
            expect(neutral).toBe(true);
          } else {
            expect(atEndpoint).toBe(true);
            expect(neutral).toBe(false);
            const owner = { ownerUserIds: [users.get(role)!] };
            const ok = {
              ...(NEUTRAL[permission] ?? {}),
              ...(SATISFY[permission]?.[role] ?? owner),
            };
            expect(await authz.can(c, permission, { attributes: ok })).toBe(true);
            // Sans ressource du tout (service qui oublie les attributs) : refus par défaut.
            expect(await authz.can(c, permission)).toBe(false);
          }
        });
      }
    }
  },
);
