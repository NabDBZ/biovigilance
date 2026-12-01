/**
 * Autorisation sur la base : validité des attributions, portée, séparation des tâches, comptes de
 * service, désignations réglementaires, politiques des modules, liste des utilisateurs autorisés.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Actor, RequestContext, UUID } from '@biovigil/contracts';
import { ENDPOINT_CHECK } from './attributes.js';
import { isSigningPermission } from './core-policies.js';
import { designationPolicy, PrismaDesignationResolver } from './designations.js';
import { PolicyRegistry } from './policy-registry.js';
import { PrismaAuthzService } from './prisma-authz.service.js';
import { PermissionCatalog, rolePermissionMatrix, syncRoleCatalog } from './role-catalog.js';
import { T0, createOrganization, createUser, designate } from './test-support/fixtures.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './test-support/scratch-db.js';

const PRODUCT = '019acb00-0000-7000-8000-0000000000a1';
const OTHER_PRODUCT = '019acb00-0000-7000-8000-0000000000a2';

const ctxOf = (
  id: string,
  kind: Actor['kind'] = 'user',
  permissions: string[] = [],
): RequestContext => ({
  actor: { kind, id: id as UUID, roles: [], permissions: new Set(permissions) },
  locale: 'fr',
  correlationId: 'authz-test',
});

describe('fonctions pures', () => {
  it('permissions de signature', () => {
    expect(isSigningPermission('core.document.approve')).toBe(true);
    expect(isSigningPermission('core.document.review')).toBe(true);
    expect(isSigningPermission('m1.case.submit')).toBe(true);
    expect(isSigningPermission('m2.psur.sign_qhp')).toBe(true);
    expect(isSigningPermission('core.settings.approve')).toBe(false);
    expect(isSigningPermission('m1.case.read')).toBe(false);
  });

  it('catalogue : permissions des manifestes, doublon refusé', () => {
    const catalog = new PermissionCatalog([
      { code: 'm1.case.read', labelKey: 'x', defaultRoles: ['pv_specialist', 'inconnu'] },
    ]);
    expect(rolePermissionMatrix(catalog).get('pv_specialist')).toContain('m1.case.read');
    expect(rolePermissionMatrix(catalog).get('employee')).toEqual([]);
    expect(
      () => new PermissionCatalog([{ code: 'core.user.manage', labelKey: 'x', defaultRoles: [] }]),
    ).toThrow();
  });
});

describe.skipIf(!hasDatabase)('autorisation sur la base', () => {
  let db: ScratchDb;
  let authz: PrismaAuthzService;
  let orgId: string;
  const flags = new Map<string, boolean>();
  const catalog = new PermissionCatalog([
    { code: 'm1.case.read', labelKey: 'x', defaultRoles: ['pv_specialist'] },
    { code: 'm2.psur.sign_qhp', labelKey: 'x', defaultRoles: ['medical_reviewer', 'pv_head'] },
  ]);

  beforeAll(async () => {
    db = await createScratchDb('authz');
    orgId = await createOrganization(db.prisma);
    authz = new PrismaAuthzService({
      db: db.prisma,
      catalog,
      flags: async (k) => flags.get(k) ?? k.startsWith('sod.'),
      now: () => T0,
    });
  });

  afterAll(async () => {
    await db?.drop();
  });

  it('synchronisation du catalogue des rôles : écarts rapportés puis idempotence', async () => {
    const seen: string[] = [];
    const changes = await syncRoleCatalog(db.prisma, catalog, {
      onChange: async (_tx, c) => {
        seen.push(c.roleCode);
      },
    });
    expect(changes).toHaveLength(11);
    expect(seen).toHaveLength(11);
    expect(changes.find((c) => c.roleCode === 'qa')).toMatchObject({
      kind: 'created',
      privilegedAfter: true,
    });
    expect(await syncRoleCatalog(db.prisma, catalog)).toEqual([]);
    await db.prisma.role.update({
      where: { code: 'qa' },
      data: { permissions: ['core.user.manage'] },
    });
    const dry = await syncRoleCatalog(db.prisma, catalog, { dryRun: true });
    expect(dry).toEqual([
      expect.objectContaining({ roleCode: 'qa', kind: 'updated', removed: ['core.user.manage'] }),
    ]);
    expect((await db.prisma.role.findUniqueOrThrow({ where: { code: 'qa' } })).permissions).toEqual(
      ['core.user.manage'],
    );
    await syncRoleCatalog(db.prisma, catalog);
  });

  it('attributions invalides : expirée, révoquée, privilégiée non approuvée, compte inactif', async () => {
    const cases = [
      await createUser(db.prisma, { roles: [{ code: 'qa', validTo: new Date('2026-11-30') }] }),
      await createUser(db.prisma, { roles: [{ code: 'qa', revoked: true }] }),
      await createUser(db.prisma, { roles: [{ code: 'qa', approved: false }] }),
      await createUser(db.prisma, { roles: ['qa'], status: 'suspended' }),
      await createUser(db.prisma, { roles: ['qa'], status: 'pending_activation' }),
      // Inspecteur sans date de fin d'accès : rôle ignoré ; accès expiré : compte inactif.
      await createUser(db.prisma, { roles: ['read_only_auditor'] }),
      await createUser(db.prisma, {
        roles: ['read_only_auditor'],
        accessExpiresAt: new Date('2026-11-30'),
      }),
    ];
    for (const id of cases) {
      expect(await authz.can(ctxOf(id), 'core.system.info', ENDPOINT_CHECK)).toBe(false);
    }
    const ok = await createUser(db.prisma, { roles: ['qa'] });
    expect(await authz.can(ctxOf(ok), 'core.system.info', ENDPOINT_CHECK)).toBe(true);
    // Les permissions portées par l'acteur (jeton) sont ignorées pour un utilisateur.
    const none = await createUser(db.prisma, {});
    expect(await authz.can(ctxOf(none, 'user', ['core.system.info']), 'core.system.info')).toBe(
      false,
    );
    expect(await authz.can(ctxOf(ok, 'system', ['core.system.info']), 'core.system.info')).toBe(
      false,
    );
    expect(await authz.can(ctxOf(ok), 'm9.inconnue.lire')).toBe(false);
    await expect(authz.assert(ctxOf(none), 'core.system.info')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('acteur résolu depuis la base (rôle de base employee automatique)', async () => {
    const id = await createUser(db.prisma, { roles: ['pv_specialist'] });
    const actor = await authz.resolveActor(id, { sessionId: 's-1' });
    expect(actor?.roles.sort()).toEqual(['employee', 'pv_specialist']);
    expect(actor?.permissions.has('m1.case.read')).toBe(true);
    expect(actor?.sessionId).toBe('s-1');
    expect(
      await authz.resolveActor(await createUser(db.prisma, { status: 'suspended' })),
    ).toBeUndefined();
    expect(await authz.resolveActor('019acb00-0000-7000-8000-00000000dead')).toBeUndefined();
  });

  it('portée par module et par produit', async () => {
    const byModule = await createUser(db.prisma, {
      roles: [{ code: 'pv_specialist', scopeModule: 'm1' }],
    });
    const c = ctxOf(byModule);
    const ref = (module: 'm1' | 'm2') => ({
      entity: { module, type: 'thing', id: PRODUCT as UUID },
    });
    expect(await authz.can(c, 'core.document.read', ENDPOINT_CHECK)).toBe(true);
    expect(await authz.can(c, 'core.document.read', ref('m1'))).toBe(true);
    expect(await authz.can(c, 'core.document.read', { attributes: { module: 'm1' } })).toBe(true);
    expect(await authz.can(c, 'core.document.read', ref('m2'))).toBe(false);
    expect(await authz.can(c, 'core.document.read')).toBe(false);

    const byProduct = await createUser(db.prisma, {
      roles: [{ code: 'regulatory_affairs', scopeProductId: PRODUCT }],
    });
    const p = ctxOf(byProduct);
    expect(await authz.can(p, 'core.template.manage', { attributes: { productId: PRODUCT } })).toBe(
      true,
    );
    expect(
      await authz.can(p, 'core.template.manage', { attributes: { productId: OTHER_PRODUCT } }),
    ).toBe(false);
  });

  it('REQ-M0-016 : séparation des tâches (flags sod.*)', async () => {
    // Attribution cumulée créée hors service (le service la refuse) : défense en profondeur.
    const adminQa = await createUser(db.prisma, { roles: ['admin_system', 'qa'] });
    const a = ctxOf(adminQa);
    expect(await authz.can(a, 'core.document.approve', ENDPOINT_CHECK)).toBe(false);
    expect(await authz.can(a, 'core.document.review', ENDPOINT_CHECK)).toBe(false);
    expect(await authz.can(a, 'core.pii.unmask', ENDPOINT_CHECK)).toBe(false);
    expect(await authz.can(a, 'core.document.create', ENDPOINT_CHECK)).toBe(false);
    expect(await authz.can(a, 'core.system.info', ENDPOINT_CHECK)).toBe(true);
    flags.set('sod.admin_cannot_sign', false);
    expect(await authz.can(a, 'core.document.approve', ENDPOINT_CHECK)).toBe(true);
    flags.delete('sod.admin_cannot_sign');

    const author = await createUser(db.prisma, { roles: ['pv_head'] });
    const c = ctxOf(author);
    expect(await authz.can(c, 'core.document.review', { attributes: { authorId: author } })).toBe(
      false,
    );
    expect(await authz.can(c, 'core.document.approve', { attributes: { authorId: author } })).toBe(
      false,
    );
    expect(await authz.can(c, 'core.document.approve', { attributes: { authorId: PRODUCT } })).toBe(
      true,
    );
    flags.set('sod.author_cannot_review', false);
    expect(await authz.can(c, 'core.document.review', { attributes: { authorId: author } })).toBe(
      true,
    );
    flags.delete('sod.author_cannot_review');

    expect(
      await authz.can(c, 'core.settings.approve', { attributes: { requestedBy: author } }),
    ).toBe(false);
    expect(await authz.can(c, 'core.flags.approve', { attributes: { requestedBy: PRODUCT } })).toBe(
      true,
    );
    expect(
      await authz.can(c, 'core.role.approve', {
        attributes: { roleCode: 'qa', assigneeId: author },
      }),
    ).toBe(false);
  });

  it('compte de service : permissions nominatives, jamais de signature', async () => {
    const svc = ctxOf(PRODUCT, 'service', ['m1.case.read', 'core.document.approve']);
    expect(await authz.can(svc, 'm1.case.read')).toBe(true);
    expect(await authz.can(svc, 'core.document.approve', ENDPOINT_CHECK)).toBe(false);
    expect(await authz.can(svc, 'core.system.info')).toBe(false);
  });

  it('désignation réglementaire exigée (qhp), repli sur des rôles tant qu’aucune n’existe', async () => {
    const policies = new PolicyRegistry();
    const resolver = new PrismaDesignationResolver(db.prisma);
    policies.register(
      designationPolicy(resolver, {
        permission: 'm2.psur.sign_qhp',
        designations: ['qhp'],
        fallbackRoles: () => ['pv_head'],
        now: () => T0,
      }),
    );
    const withPolicies = new PrismaAuthzService({
      db: db.prisma,
      catalog,
      policies,
      now: () => T0,
    });
    const reviewer = await createUser(db.prisma, { roles: ['medical_reviewer'] });
    const head = await createUser(db.prisma, { roles: ['pv_head'] });
    const res = { attributes: { documentId: PRODUCT } };
    // Aucune désignation qhp : repli sur pv_head.
    expect(await withPolicies.can(ctxOf(reviewer), 'm2.psur.sign_qhp', res)).toBe(false);
    expect(await withPolicies.can(ctxOf(head), 'm2.psur.sign_qhp', res)).toBe(true);
    expect(await withPolicies.can(ctxOf(reviewer), 'm2.psur.sign_qhp', ENDPOINT_CHECK)).toBe(true);
    // Désignation active : seule la personne désignée signe.
    await designate(db.prisma, orgId, reviewer, 'qhp');
    expect(await withPolicies.can(ctxOf(reviewer), 'm2.psur.sign_qhp', res)).toBe(true);
    expect(await withPolicies.can(ctxOf(head), 'm2.psur.sign_qhp', res)).toBe(false);
    // Désignation échue : refus.
    const former = await createUser(db.prisma, { roles: ['medical_reviewer'] });
    await designate(db.prisma, orgId, former, 'qhp', new Date('2026-11-30'));
    expect(await withPolicies.can(ctxOf(former), 'm2.psur.sign_qhp', res)).toBe(false);
    expect(await resolver.designationsOf(reviewer, T0)).toEqual(new Set(['qhp']));
    expect(() =>
      designationPolicy(resolver, { permission: 'x', designations: ['nope' as never] }),
    ).toThrow();

    // Politique d'un module qui échoue : refus.
    policies.register({
      permission: 'm1.case.read',
      descriptionKey: 'x',
      evaluate: () => {
        throw new Error('panne');
      },
    });
    const specialist = await createUser(db.prisma, { roles: ['pv_specialist'] });
    expect(await withPolicies.can(ctxOf(specialist), 'm1.case.read')).toBe(false);
    expect(PolicyRegistry.fromManifests([]).policiesFor('m1.case.read')).toEqual([]);
  });

  it('REQ-M0-012 : liste des utilisateurs autorisés à une date', async () => {
    const active = await createUser(db.prisma, { roles: ['qa'] });
    const pending = await createUser(db.prisma, { roles: [{ code: 'pv_head', approved: false }] });
    const suspended = await createUser(db.prisma, { roles: ['qa'], status: 'suspended' });
    const rows = await authz.listAuthorizedUsers(T0.toISOString());
    const byId = new Map(rows.map((r) => [r.userId as string, r]));
    expect(byId.get(active)?.roles.map((r) => r.code)).toEqual(['qa']);
    expect(byId.get(active)?.roles[0]?.approvedBy).toBeDefined();
    expect(byId.get(pending)?.roles).toEqual([]);
    expect(byId.has(suspended)).toBe(false);
    expect(await authz.listAuthorizedUsers('2026-10-01T00:00:00.000Z')).toEqual([]);
  });
});
