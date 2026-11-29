/**
 * Attributions de rôles : double approbation des rôles privilégiés, séparation des tâches, audit
 * et événements (REQ-M0-008, REQ-M0-011, REQ-M0-016). Audit et bus : simulacres de
 * `@biovigil/testing` ; base PostgreSQL réelle pour les attributions.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { createInMemoryCore, type InMemoryCore } from '@biovigil/testing';
import { PrismaAuthzService } from './prisma-authz.service.js';
import { IDENTITY_ENTITY_TYPES, RoleAssignmentService } from './role-assignments.js';
import { PermissionCatalog, syncRoleCatalog } from './role-catalog.js';
import { T0, createUser } from './test-support/fixtures.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './test-support/scratch-db.js';

const ctxOf = (id: string): RequestContext => ({
  actor: { kind: 'user', id: id as UUID, roles: [], permissions: new Set() },
  locale: 'fr',
  correlationId: `corr-${id.slice(-4)}`,
});

describe.skipIf(!hasDatabase)('attributions de rôles', () => {
  let db: ScratchDb;
  let core: InMemoryCore;
  let service: RoleAssignmentService;
  let authz: PrismaAuthzService;
  const flags = new Map<string, boolean>();
  const people: Record<string, string> = {};

  beforeAll(async () => {
    db = await createScratchDb('roles');
    const catalog = new PermissionCatalog();
    await syncRoleCatalog(db.prisma, catalog);
    authz = new PrismaAuthzService({ db: db.prisma, catalog, now: () => T0 });
    for (const role of ['admin_system', 'qa', 'pv_head', 'qp_rsd', 'pv_specialist'] as const) {
      people[role] = await createUser(db.prisma, { roles: [role] });
    }
    people.qa2 = await createUser(db.prisma, { roles: ['qa'] });
  });

  beforeEach(() => {
    core = createInMemoryCore();
    for (const t of IDENTITY_ENTITY_TYPES) core.entityTypes.register(t);
    flags.clear();
    service = new RoleAssignmentService({
      db: db.prisma,
      authz,
      audit: core.audit,
      events: core.events,
      flags: async (k) => flags.get(k) ?? k.startsWith('sod.'),
      now: () => T0,
    });
  });

  afterAll(async () => {
    await db?.drop();
  });

  it('REQ-M0-011 REQ-M0-016 : rôle privilégié attribué par deux personnes, audité', async () => {
    const target = await createUser(db.prisma, {});
    const admin = ctxOf(people.admin_system!);
    const pending = await service.request(admin, {
      userId: target,
      roleCode: 'qa',
      reason: 'Arrivée dans l’équipe qualité (synthétique)',
    });
    expect(pending.state).toBe('pending_approval');
    // Le rôle n'est pas encore effectif.
    expect(await authz.can(ctxOf(target), 'core.system.info')).toBe(false);
    // L'admin système ne peut pas approuver sa propre demande.
    await expect(service.approve(admin, pending.id, 'auto-approbation')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const approved = await service.approve(ctxOf(people.qa!), pending.id, 'Formation vérifiée');
    expect(approved).toMatchObject({ state: 'active', approvedBy: people.qa });
    expect(await authz.can(ctxOf(target), 'core.system.info')).toBe(true);
    await expect(service.approve(ctxOf(people.qa2!), pending.id, 'encore')).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });

    const trail = core.audit.all().filter((e) => e.entityId === pending.id);
    expect(trail.map((e) => [e.action, e.actorId, e.approvedBy])).toEqual([
      ['create', people.admin_system, null],
      ['grant', people.qa, people.qa],
    ]);
    expect(trail.every((e) => e.at && e.reason)).toBe(true);
    expect((await core.audit.verifyChain()).ok).toBe(true);
    expect(core.events.published().map((e) => e.name)).toEqual([
      'core.user.role_requested',
      'core.user.role_granted',
    ]);
  });

  it('second approbateur : jamais le demandeur ni le bénéficiaire ; pv_head seulement pour qa', async () => {
    const t1 = await createUser(db.prisma, {});
    const byQa = await service.request(ctxOf(people.qa!), {
      userId: t1,
      roleCode: 'pv_head',
      reason: 'Suppléance (synthétique)',
    });
    await expect(service.approve(ctxOf(people.qa!), byQa.id, 'moi-même')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(service.approve(ctxOf(people.pv_head!), byQa.id, 'pv')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect((await service.approve(ctxOf(people.qa2!), byQa.id, 'ok')).state).toBe('active');
    // Le bénéficiaire (devenu pv_head) ne peut pas approuver sa propre attribution « qa ».
    const own = await service.request(ctxOf(people.qa!), {
      userId: t1,
      roleCode: 'qa',
      reason: 'cumul',
    });
    await expect(service.approve(ctxOf(t1), own.id, 'moi')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect((await service.approve(ctxOf(people.pv_head!), own.id, 'ok')).state).toBe('active');
  });

  it('rôle non privilégié : actif immédiatement ; portée des demandes conditionnelles', async () => {
    const t = await createUser(db.prisma, {});
    const v = await service.request(ctxOf(people.pv_head!), {
      userId: t,
      roleCode: 'pv_specialist',
      scope: { module: 'm1' },
      reason: 'Équipe PV',
    });
    expect(v).toMatchObject({ state: 'active', scope: { module: 'm1' } });
    expect(core.events.published().map((e) => e.name)).toEqual([
      'core.user.role_requested',
      'core.user.role_granted',
    ]);
    // pv_head ne demande que des rôles de son équipe PV ; qp_rsd seulement le rôle RSD.
    await expect(
      service.request(ctxOf(people.pv_head!), {
        userId: t,
        roleCode: 'regulatory_affairs',
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      service.request(ctxOf(people.qp_rsd!), { userId: t, roleCode: 'pv_specialist', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      service.request(ctxOf(people.pv_specialist!), {
        userId: t,
        roleCode: 'pv_specialist',
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      service.request(ctxOf(people.pv_head!), {
        userId: t,
        roleCode: 'pv_specialist',
        scope: { module: 'm1' },
        reason: 'doublon',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('REQ-M0-016 : l’admin système ne cumule aucun rôle métier ; pas d’auto-attribution', async () => {
    const admin = ctxOf(people.admin_system!);
    const t = await createUser(db.prisma, { roles: ['pv_specialist'] });
    await expect(
      service.request(admin, { userId: t, roleCode: 'admin_system', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'CONFLICT', i18nKey: 'errors.roles.admin_separation' });
    const a = await createUser(db.prisma, { roles: ['admin_system'] });
    await expect(
      service.request(admin, { userId: a, roleCode: 'qa', reason: 'x' }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    flags.set('sod.admin_separated_from_business', false);
    expect((await service.request(admin, { userId: a, roleCode: 'qa', reason: 'x' })).state).toBe(
      'pending_approval',
    );
    await expect(
      service.request(admin, { userId: people.admin_system!, roleCode: 'qa', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', i18nKey: 'errors.roles.self_assignment' });
  });

  it('REQ-M0-008 : attestation de formation exigée si le flag est activé', async () => {
    const t = await createUser(db.prisma, {});
    flags.set('rbac.require_training_attestation', true);
    await expect(
      service.request(ctxOf(people.qa!), { userId: t, roleCode: 'pv_specialist', reason: 'x' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      i18nKey: 'errors.roles.training_evidence_required',
    });
    const v = await service.request(ctxOf(people.qa!), {
      userId: t,
      roleCode: 'pv_specialist',
      trainingEvidenceDocumentId: '019acb00-0000-7000-8000-00000000d0c1',
      reason: 'x',
    });
    expect(v.trainingEvidenceDocumentId).toBe('019acb00-0000-7000-8000-00000000d0c1');
  });

  it('inspecteur : date de fin obligatoire, au plus 30 jours', async () => {
    const t = await createUser(db.prisma, {});
    const qa = ctxOf(people.qa!);
    await expect(
      service.request(qa, { userId: t, roleCode: 'read_only_auditor', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      service.request(qa, {
        userId: t,
        roleCode: 'read_only_auditor',
        validTo: '2027-01-15T00:00:00.000Z',
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      service.request(qa, {
        userId: t,
        roleCode: 'qa',
        validTo: '2026-11-01T00:00:00.000Z',
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const v = await service.request(qa, {
      userId: t,
      roleCode: 'read_only_auditor',
      validTo: '2026-12-20T00:00:00.000Z',
      reason: 'Inspection BPV (synthétique)',
    });
    expect(v.state).toBe('active');
  });

  it('révocation auditée ; refus sur une attribution inconnue ou déjà révoquée', async () => {
    const t = await createUser(db.prisma, {});
    const qa = ctxOf(people.qa!);
    const v = await service.request(qa, { userId: t, roleCode: 'regulatory_affairs', reason: 'x' });
    const r = await service.revoke(qa, v.id, 'Départ (synthétique)');
    expect(r.state).toBe('revoked');
    await expect(service.revoke(qa, v.id, 'encore')).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    const missing = '019acb00-0000-7000-8000-00000000dead';
    await expect(service.revoke(qa, missing, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.approve(qa, missing, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      service.request(qa, { userId: missing, roleCode: 'qa', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      service.request(qa, { userId: t, roleCode: 'super_admin', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const svc = await createUser(db.prisma, { isServiceAccount: true });
    await expect(
      service.request(qa, { userId: svc, roleCode: 'qa', reason: 'x' }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    expect(core.audit.all().map((e) => e.action)).toEqual(['grant', 'revoke']);
    expect(core.events.published().at(-1)?.name).toBe('core.user.role_revoked');
  });
});
