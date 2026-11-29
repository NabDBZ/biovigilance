/**
 * Référentiels par l'API (lot M0-42), contre PostgreSQL avec l'audit chaîné et l'outbox réels :
 * CRUD audité avec motif, suppression logique seulement, statut du DIN (transitions), désignations
 * datées et `listPersonsByRole`, ententes, jours fériés saisis puis approuvés, autorisations de
 * communication hors Québec. Données synthétiques seulement (DIN fictifs `99xxxxxx`).
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  errorResponseSchema,
  m0Api,
  referentialViewSchemas,
  type RoleCode,
  type UUID,
} from '@biovigil/contracts';
import { syncRoleCatalog } from '@biovigil/identity/authz';
import { createApiApplication } from '../src/app.module.js';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { loadApiConfig } from '../src/m0-core/core.module/index.js';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import {
  type PrismaReferentialService,
  REFERENTIAL_ENTITY_TYPES,
  REFERENTIAL_SERVICE,
  ReferentialsModule,
} from '../src/m0-core/referentials/index.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';
import { realAudit, realBus, userWithRoles } from './support/real-core.js';

const T0 = new Date('2026-12-01T15:00:00.000Z');
const CANARY_NAME = 'CANARI-PII-PERSONNE-0001';
const ADDRESS = { line1: '1 rue Fictive', city: 'Montréal', province: 'QC', country: 'CA' };

describe.skipIf(!hasDatabase)('Référentiels par l’API (PostgreSQL)', () => {
  let db: ScratchDb;
  let app: NestFastifyApplication;
  const ids: Record<string, UUID> = {};
  const M5_SERVICE = '019acb00-0000-7000-8000-00000000a005' as UUID;

  beforeAll(async () => {
    db = await createScratchDb('referentials');
    await syncRoleCatalog(db.prisma, new ManifestRegistry());
    const roles: RoleCode[] = [
      'qa',
      'regulatory_affairs',
      'pv_head',
      'qp_rsd',
      'pv_specialist',
      'admin_system',
      'privacy_officer',
    ];
    for (const r of roles) ids[r] = await userWithRoles(db.prisma, [r]);
    ids.qa2 = await userWithRoles(db.prisma, ['qa']);
    app = await createApiApplication({
      config: loadApiConfig({ NODE_ENV: 'test', DATABASE_URL: db.url, OIDC_MODE: 'dev-stub' }),
      db: db.prisma,
      services: { audit: realAudit(REFERENTIAL_ENTITY_TYPES), events: realBus(db.prisma) },
      imports: [ReferentialsModule.forRoot()],
      now: () => T0,
    });
  });

  afterAll(async () => {
    await app?.close();
    await db?.drop();
  });

  const headers = (who: UUID | 'm5') => ({
    authorization: `Bearer ${
      who === 'm5'
        ? devStubToken({
            sub: M5_SERVICE,
            kind: 'service',
            permissions: ['core.referential.write', 'core.referential.read'],
          })
        : devStubToken({ sub: who, roles: ['qa'] })
    }`,
    'content-type': 'application/json',
  });
  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    who: UUID | 'm5',
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url: `/api/v1/m0${url}`,
      headers: headers(who),
      ...(payload !== undefined ? { payload: JSON.stringify(payload) } : {}),
    });
  const errorCode = (res: { json: () => unknown }) =>
    errorResponseSchema.parse(res.json()).error.code;
  const outbox = (name: string) =>
    db.prisma.eventOutbox.findMany({ where: { name }, orderBy: { occurredAt: 'asc' } });
  const auditOf = (entityId: string) =>
    db.prisma.auditEvent.findMany({ where: { entityId }, orderBy: { seq: 'asc' } });

  async function document(): Promise<UUID> {
    const node = await db.prisma.classificationNode.upsert({
      where: { code: 'SYN-01' },
      update: {},
      create: {
        code: 'SYN-01',
        titleFr: 'Ententes (synthétique)',
        titleEn: 'Agreements (synthetic)',
        defaultRetentionClass: 'DEFAULT_UNCLASSIFIED',
        defaultConfidentiality: 'internal',
      },
    });
    const d = await db.prisma.document.create({
      data: {
        number: `BIO-DOC-2026-${Math.floor(Math.random() * 1e6)
          .toString()
          .padStart(6, '0')}`,
        type: 'agreement',
        title: 'Entente synthétique',
        module: 'm0',
        language: 'fr',
        confidentiality: 'internal',
        classificationNodeId: node.id,
        retentionClassCode: 'DEFAULT_UNCLASSIFIED',
        ownerUserId: ids.qa!,
        createdBy: ids.qa!,
      },
    });
    return d.id as UUID;
  }

  it('REQ-M0-018 REQ-M0-019 REQ-M0-021 : CRUD audité avec motif et événements par l’outbox', async () => {
    const org = await call('POST', '/referentials/organization', ids.regulatory_affairs!, {
      data: {
        legalName: 'Laboratoire Fictif inc.',
        neq: '1234567890',
        address: ADDRESS,
        countryCode: 'CA',
        provinceCode: 'QC',
        roles: ['licensor'],
      },
    });
    expect(org.statusCode, org.body).toBe(201);
    ids.org = referentialViewSchemas.organization.parse(org.json()).id;
    const badNeq = await call('POST', '/referentials/organization', ids.qa!, {
      data: { legalName: 'X', neq: '123', address: ADDRESS, countryCode: 'CA', roles: [] },
    });
    expect(errorCode(badNeq)).toBe('VALIDATION');

    const sub = await call('POST', '/referentials/substance', ids.qp_rsd!, {
      data: {
        innFr: 'méthylphénidate',
        innEn: 'methylphenidate',
        rsdSchedule: 'annex2_part1_controlled',
        symbol: 'C',
      },
    });
    expect(sub.statusCode, sub.body).toBe(201);
    ids.substance = referentialViewSchemas.substance.parse(sub.json()).id;

    // qp_rsd ne peut pas écrire un produit (◐ : substances et personnes RSD seulement).
    const productBody = {
      data: {
        brandName: 'Bio-Synthétique ER',
        dosageForm: 'tablet_extended_release',
        route: 'oral',
        sterile: false,
        status: 'development',
        substanceIds: [ids.substance],
      },
    };
    expect((await call('POST', '/referentials/product', ids.qp_rsd!, productBody)).statusCode).toBe(
      403,
    );
    expect(
      (await call('POST', '/referentials/product', ids.admin_system!, productBody)).statusCode,
    ).toBe(403);
    expect(
      (await call('POST', '/referentials/product', ids.pv_specialist!, productBody)).statusCode,
    ).toBe(403);
    const prod = await call('POST', '/referentials/product', ids.regulatory_affairs!, productBody);
    expect(prod.statusCode, prod.body).toBe(201);
    const product = referentialViewSchemas.product.parse(prod.json());
    ids.product = product.id;
    expect(product.substanceIds).toEqual([ids.substance]);
    expect(errorCode(await call('POST', '/referentials/product', ids.qa!, productBody))).toBe(
      'CONFLICT',
    );
    expect(
      errorCode(
        await call('POST', '/referentials/product', ids.qa!, {
          data: { ...productBody.data, id: randomUUID() },
        }),
      ),
    ).toBe('VALIDATION');

    // Modification partielle : motif obligatoire, puis audit avant/après et chemins modifiés.
    const noReason = await call('PATCH', `/referentials/product/${ids.product}`, ids.qa!, {
      data: { status: 'submitted' },
    });
    expect(errorCode(noReason)).toBe('REASON_REQUIRED');
    const patched = await call('PATCH', `/referentials/product/${ids.product}`, ids.qa!, {
      data: { status: 'submitted', storageCondition: '15-25 °C' },
      reason: 'Présentation déposée (synthétique)',
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect(referentialViewSchemas.product.parse(patched.json()).status).toBe('submitted');
    // Composition : ajout seulement (aucune suppression physique de la liaison).
    const removal = await call('PATCH', `/referentials/product/${ids.product}`, ids.qa!, {
      data: { substanceIds: [] },
      reason: 'Retrait',
    });
    expect(errorCode(removal)).toBe('VALIDATION');
    const audit = await auditOf(ids.product);
    expect(audit.map((a) => a.action)).toEqual(['create', 'update']);
    expect(audit[1]).toMatchObject({
      actorId: ids.qa,
      reason: 'Présentation déposée (synthétique)',
    });
    expect(audit[1]?.changedPaths).toEqual(expect.arrayContaining(['status', 'storageCondition']));
    const updated = (await outbox('core.referential.updated')).map((e) => e.payload);
    expect(updated).toContainEqual({
      kind: 'product',
      id: ids.product,
      changedPaths: ['status', 'storageCondition'],
    });

    const list = await call('GET', '/referentials/product?limit=1', ids.pv_specialist!);
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ total: 1, items: [{ id: ids.product }] });
    expect((await call('GET', `/referentials/product/${randomUUID()}`, ids.qa!)).statusCode).toBe(
      404,
    );
    expect((await call('GET', '/referentials/inconnu', ids.qa!)).statusCode).toBe(400);
  });

  it('statut du DIN : transitions contrôlées, demande de M5 (compte de service), événement', async () => {
    const created = await call('POST', '/referentials/presentation', ids.qa!, {
      data: { productId: ids.product, strength: '36 mg', dinStatus: 'pending' },
    });
    expect(created.statusCode, created.body).toBe(201);
    ids.presentation = referentialViewSchemas.presentation.parse(created.json()).id;
    const din = `/referentials/presentation/${ids.presentation}/din-status`;

    expect(errorCode(await call('POST', din, 'm5', { to: 'marketed', reason: 'Saut' }))).toBe(
      'INVALID_STATE',
    );
    expect(errorCode(await call('POST', din, 'm5', { to: 'assigned', reason: 'Sans DIN' }))).toBe(
      'VALIDATION',
    );
    expect(
      errorCode(await call('POST', din, 'm5', { to: 'assigned', din: '1234', reason: 'x' })),
    ).toBe('VALIDATION');
    expect(errorCode(await call('POST', din, 'm5', { to: 'assigned', din: '99000001' }))).toBe(
      'VALIDATION',
    );
    const assigned = await call('POST', din, 'm5', {
      to: 'assigned',
      din: '99000001',
      reason: 'Avis de conformité (synthétique)',
    });
    expect(assigned.statusCode, assigned.body).toBe(200);
    expect(referentialViewSchemas.presentation.parse(assigned.json())).toMatchObject({
      din: '99000001',
      dinStatus: 'assigned',
    });
    expect(errorCode(await call('POST', din, 'm5', { to: 'marketed', reason: 'Sans date' }))).toBe(
      'VALIDATION',
    );
    const marketed = await call('POST', din, ids.regulatory_affairs!, {
      to: 'marketed',
      marketDate: '2026-11-15',
      reason: 'Première vente (synthétique)',
    });
    expect(referentialViewSchemas.presentation.parse(marketed.json()).dinStatus).toBe('marketed');
    // Un DIN attribué ne change pas, même par PATCH ; le statut par PATCH suit les mêmes règles.
    const dinChange = await call(
      'PATCH',
      `/referentials/presentation/${ids.presentation}`,
      ids.qa!,
      {
        data: { din: '99000002' },
        reason: 'Correction',
      },
    );
    expect(errorCode(dinChange)).toBe('VALIDATION');
    const back = await call('PATCH', `/referentials/presentation/${ids.presentation}`, ids.qa!, {
      data: { dinStatus: 'pending' },
      reason: 'Retour',
    });
    expect(errorCode(back)).toBe('INVALID_STATE');
    await call('POST', din, 'm5', { to: 'cancelled', reason: 'Avis d’annulation (synthétique)' });
    expect(
      errorCode(await call('POST', din, 'm5', { to: 'marketed', reason: 'Réactivation' })),
    ).toBe('INVALID_STATE');

    const changes = (await outbox('core.presentation.din_status_changed')).map((e) => e.payload);
    expect(changes).toEqual([
      { presentationId: ids.presentation, din: '99000001', from: 'pending', to: 'assigned' },
      { presentationId: ids.presentation, din: '99000001', from: 'assigned', to: 'marketed' },
      { presentationId: ids.presentation, din: '99000001', from: 'marketed', to: 'cancelled' },
    ]);
    const byDin = await call('GET', '/referentials/presentation?din=99000001', ids.pv_specialist!);
    expect(byDin.json()).toMatchObject({
      total: 1,
      items: [{ id: ids.presentation, dinStatus: 'cancelled' }],
    });
    const svc = app.get<PrismaReferentialService>(REFERENTIAL_SERVICE);
    expect((await svc.findPresentationByDin('99000001'))?.id).toBe(ids.presentation);
    expect((await svc.getProduct(ids.product!)).presentations.map((p) => p.din)).toEqual([
      '99000001',
    ]);
  });

  it('REQ-M0-022 : suppression logique seulement, motif obligatoire, refus si l’élément est utilisé', async () => {
    const del = (kind: string, id: string, payload: unknown, who = ids.qa!) =>
      call('DELETE', `/referentials/${kind}/${id}`, who, payload);
    expect(errorCode(await del('substance', ids.substance!, {}))).toBe('VALIDATION');
    expect(errorCode(await del('substance', ids.substance!, { reason: 'Inutilisée' }))).toBe(
      'CONFLICT',
    );
    expect(errorCode(await del('product', ids.product!, { reason: 'Abandon' }))).toBe('CONFLICT');
    expect(
      (await del('presentation', ids.presentation!, { reason: 'DIN annulé' })).statusCode,
    ).toBe(204);
    expect(
      (await del('product', ids.product!, { reason: 'Abandon (synthétique)' })).statusCode,
    ).toBe(204);
    expect((await call('GET', `/referentials/product/${ids.product}`, ids.qa!)).statusCode).toBe(
      404,
    );
    const withDeleted = await call('GET', '/referentials/product?includeDeleted=true', ids.qa!);
    expect(withDeleted.json()).toMatchObject({ total: 1 });
    const row = await db.prisma.product.findUniqueOrThrow({ where: { id: ids.product! } });
    expect(row.deletedAt).not.toBeNull();
    const audit = await auditOf(ids.product!);
    expect(audit.at(-1)).toMatchObject({ action: 'soft_delete', reason: 'Abandon (synthétique)' });
    const edit = await call('PATCH', `/referentials/product/${ids.product}`, ids.qa!, {
      data: { status: 'authorized' },
      reason: 'Après suppression',
    });
    expect(edit.statusCode).toBe(404);
    expect(
      (await del('substance', ids.substance!, { reason: 'Plus utilisée' }, ids.qp_rsd!)).statusCode,
    ).toBe(204);
  });

  it('REQ-M0-060 : désignations datées, listPersonsByRole, conditions ◐, aucune PII en clair dans l’audit', async () => {
    const person = await call('POST', '/referentials/person', ids.qa!, {
      data: {
        organizationId: ids.org,
        fullName: CANARY_NAME,
        title: 'Pharmacienne (fictive)',
        workEmail: 'rq.fictive@example.test',
      },
    });
    expect(person.statusCode, person.body).toBe(201);
    ids.person = referentialViewSchemas.person.parse(person.json()).id;
    const designations = `/referentials/person/${ids.person}/designations`;

    // pv_head ne désigne pas un RQ (domaine RSD) ; qp_rsd oui.
    expect(
      (await call('POST', designations, ids.pv_head!, { role: 'qp', validFrom: '2026-11-01' }))
        .statusCode,
    ).toBe(403);
    const designated = await call('POST', designations, ids.qp_rsd!, {
      role: 'qp',
      siteRef: 'SITE-SYN-01',
      validFrom: '2026-11-01',
      reason: 'Nomination (synthétique)',
    });
    expect(designated.statusCode, designated.body).toBe(201);
    const view = referentialViewSchemas.person.parse(designated.json());
    const tenure = view.regulatoryRoles[0]!;
    expect(tenure).toMatchObject({ role: 'qp', validFrom: '2026-11-01', siteRef: 'SITE-SYN-01' });
    expect(
      errorCode(
        await call('POST', designations, ids.qa!, {
          role: 'qp',
          siteRef: 'SITE-SYN-01',
          validFrom: '2026-12-01',
        }),
      ),
    ).toBe('CONFLICT');
    expect(
      errorCode(
        await call('POST', designations, ids.qa!, {
          role: 'qp',
          validFrom: '2026-12-02',
          validTo: '2026-12-01',
        }),
      ),
    ).toBe('VALIDATION');

    const svc = app.get<PrismaReferentialService>(REFERENTIAL_SERVICE);
    expect((await svc.listPersonsByRole('qp')).map((p) => p.id)).toEqual([ids.person]);
    expect(await svc.listPersonsByRole('qp', '2026-10-31')).toEqual([]);
    expect(await svc.listPersonsByRole('rp')).toEqual([]);
    const byRole = await call(
      'GET',
      '/referentials/person?role=qp&asOf=2026-11-15',
      ids.pv_specialist!,
    );
    expect(byRole.json()).toMatchObject({ total: 1, items: [{ id: ids.person }] });

    // La personne relève maintenant du domaine RSD : qp_rsd peut la modifier, pv_head non.
    expect(
      (
        await call('PATCH', `/referentials/person/${ids.person}`, ids.pv_head!, {
          data: { title: 'X' },
          reason: 'Essai',
        })
      ).statusCode,
    ).toBe(403);
    const retitled = await call('PATCH', `/referentials/person/${ids.person}`, ids.qp_rsd!, {
      data: { title: 'Responsable qualifiée (fictive)' },
      reason: 'Changement de titre',
    });
    expect(retitled.statusCode, retitled.body).toBe(200);

    const end = `${designations}/${tenure.id}/end`;
    expect(errorCode(await call('POST', end, ids.qp_rsd!, { validTo: '2026-12-31' }))).toBe(
      'VALIDATION',
    );
    expect(
      errorCode(await call('POST', end, ids.qp_rsd!, { validTo: '2026-10-01', reason: 'Départ' })),
    ).toBe('VALIDATION');
    const ended = await call('POST', end, ids.qp_rsd!, {
      validTo: '2026-12-31',
      reason: 'Départ (synthétique)',
    });
    expect(ended.statusCode, ended.body).toBe(200);
    expect(referentialViewSchemas.person.parse(ended.json()).regulatoryRoles[0]?.validTo).toBe(
      '2026-12-31',
    );
    expect(
      errorCode(
        await call('POST', end, ids.qp_rsd!, { validTo: '2027-01-31', reason: 'Prolongation' }),
      ),
    ).toBe('INVALID_STATE');
    expect(
      errorCode(
        await call('DELETE', `/referentials/person/${ids.person}`, ids.qa!, { reason: 'Départ' }),
      ),
    ).toBe('CONFLICT');

    const roleEvents = (await outbox('core.person.regulatory_role_changed')).map((e) => e.payload);
    expect(roleEvents).toEqual([
      { personId: ids.person, role: 'qp', change: 'designated', effectiveDate: '2026-11-01' },
      { personId: ids.person, role: 'qp', change: 'ended', effectiveDate: '2026-12-31' },
    ]);
    // Nom et courriel chiffrés dans la piste d'audit ; jamais dans les événements.
    const raw = await db.prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM audit_events WHERE before::text LIKE $1 OR after::text LIKE $1`,
      `%${CANARY_NAME}%`,
    );
    expect(Number(raw[0]?.n)).toBe(0);
    const outboxRaw = await db.prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM event_outbox WHERE payload::text LIKE $1`,
      `%${CANARY_NAME}%`,
    );
    expect(Number(outboxRaw[0]?.n)).toBe(0);
    expect((await auditOf(ids.person!)).map((a) => a.action)).toEqual(['create', 'update']);
  });

  it('partenaires et ententes ; autorisations réglementaires', async () => {
    const partner = await call('POST', '/referentials/partner', ids.qa!, {
      data: { organizationId: ids.org, partnerType: 'licensor', active: true },
    });
    expect(partner.statusCode, partner.body).toBe(201);
    ids.partner = referentialViewSchemas.partner.parse(partner.json()).id;
    const agreements = `/referentials/partner/${ids.partner}/agreements`;
    expect(
      errorCode(
        await call('POST', agreements, ids.qa!, {
          kind: 'sdea',
          documentId: randomUUID(),
          effectiveFrom: '2026-01-01',
        }),
      ),
    ).toBe('VALIDATION');
    const docId = await document();
    const added = await call('POST', agreements, ids.qa!, {
      kind: 'sdea',
      documentId: docId,
      effectiveFrom: '2026-01-01',
      reason: 'Entente signée (synthétique)',
    });
    expect(added.statusCode, added.body).toBe(201);
    const listed = await call('GET', agreements, ids.pv_specialist!);
    expect(listed.json()).toEqual([
      m0Api.referentials.partnerAgreementViewSchema.parse(added.json()),
    ]);

    const auth = await call('POST', '/referentials/authorization', ids.regulatory_affairs!, {
      data: {
        type: 'right_to_sell',
        status: 'active',
        holderOrganizationId: ids.org,
        issuedAt: '2026-01-01',
        expiresAt: '2025-01-01',
      },
    });
    expect(errorCode(auth)).toBe('VALIDATION');
    const ok = await call('POST', '/referentials/authorization', ids.regulatory_affairs!, {
      data: {
        type: 'right_to_sell',
        status: 'active',
        holderOrganizationId: ids.org,
        issuedAt: '2026-01-01',
      },
    });
    expect(ok.statusCode, ok.body).toBe(201);
    const filtered = await call(
      'GET',
      `/referentials/authorization?organizationId=${ids.org}&status=active`,
      ids.qa!,
    );
    expect(filtered.json()).toMatchObject({ total: 1 });
  });

  it('REQ-M0-005 : jours fériés saisis puis approuvés par une seconde personne (aucun amorçage)', async () => {
    expect((await call('GET', '/holidays', ids.qa!)).json()).toEqual([]);
    const body = {
      calendar: 'QC',
      date: '2027-06-24',
      nameFr: 'Jour férié synthétique',
      nameEn: 'Synthetic holiday',
      sourceUrl: 'https://example.test/jours-feries',
    };
    expect((await call('POST', '/holidays', ids.pv_head!, body)).statusCode).toBe(403);
    const proposed = await call('POST', '/holidays', ids.admin_system!, body);
    expect(proposed.statusCode, proposed.body).toBe(202);
    const { changeRequestId } = m0Api.changeRequestCreatedSchema.parse(proposed.json());
    expect(errorCode(await call('POST', '/holidays', ids.qa!, body))).toBe('CONFLICT');
    expect((await call('GET', '/holidays', ids.qa!)).json()).toEqual([]);

    const approve = `/holidays/changes/${changeRequestId}/approve`;
    // Le demandeur ne peut pas approuver ; l'admin système non plus (proposition seulement).
    expect((await call('POST', approve, ids.admin_system!, { reason: 'moi' })).statusCode).toBe(
      403,
    );
    const pending = await call('GET', '/holidays/changes?status=proposed', ids.qa!);
    expect(pending.json()).toMatchObject({
      total: 1,
      items: [{ id: changeRequestId, status: 'proposed' }],
    });
    const approved = await call('POST', approve, ids.qa!, {
      reason: 'Vérifié sur la page officielle',
    });
    expect(approved.statusCode, approved.body).toBe(200);
    expect(m0Api.holidayViewSchema.parse(approved.json())).toMatchObject({
      date: '2027-06-24',
      approvedBy: ids.qa,
    });
    expect(errorCode(await call('POST', approve, ids.qa2!, { reason: 'Encore' }))).toBe(
      'INVALID_STATE',
    );
    expect(
      (await call('GET', '/holidays?calendar=QC&year=2027', ids.admin_system!)).json(),
    ).toHaveLength(1);
    const changed = (await outbox('core.config.changed')).map((e) => e.payload);
    expect(changed).toEqual([
      { changeRequestId, targetKind: 'holiday', targetKey: 'holidays.QC.2027-06-24' },
    ]);

    const other = await call('POST', '/holidays', ids.qa!, { ...body, date: '2027-07-01' });
    const otherId = m0Api.changeRequestCreatedSchema.parse(other.json()).changeRequestId;
    expect(
      (await call('POST', `/holidays/changes/${otherId}/approve`, ids.qa!, { reason: 'moi' }))
        .statusCode,
    ).toBe(403);
    const rejected = await call('POST', `/holidays/changes/${otherId}/reject`, ids.qa2!, {
      reason: 'Date erronée',
    });
    expect(rejected.statusCode, rejected.body).toBe(200);
    expect(m0Api.configChangeViewSchema.parse(rejected.json()).status).toBe('rejected');
    expect((await auditOf(changeRequestId)).map((a) => a.action)).toEqual([
      'create',
      'config_change',
    ]);
  });

  it('REQ-M0-058 : autorisation de communication hors Québec (EFVP + entente), fin motivée', async () => {
    const efvp = await document();
    const agreement = await document();
    const base = {
      organizationId: ids.org,
      destinationCountry: 'IN',
      purpose: 'Traitement PV délégué (synthétique)',
      efvpDocumentId: efvp,
      agreementDocumentId: agreement,
    };
    // pv_head ne fait que proposer : enregistrement refusé.
    expect((await call('POST', '/transfer-authorizations', ids.pv_head!, base)).statusCode).toBe(
      403,
    );
    expect(
      errorCode(
        await call('POST', '/transfer-authorizations', ids.qa!, {
          ...base,
          agreementDocumentId: efvp,
        }),
      ),
    ).toBe('VALIDATION');
    expect(
      errorCode(
        await call('POST', '/transfer-authorizations', ids.qa!, {
          ...base,
          destinationCountry: 'CA',
          destinationProvince: 'QC',
        }),
      ),
    ).toBe('VALIDATION');
    const created = await call('POST', '/transfer-authorizations', ids.privacy_officer!, base);
    expect(created.statusCode, created.body).toBe(201);
    const view = m0Api.dataTransferAuthorizationViewSchema.parse(created.json());
    expect(view).toMatchObject({ validFrom: '2026-12-01', approvedBy: ids.privacy_officer });
    expect((await call('GET', '/transfer-authorizations', ids.qa!)).json()).toMatchObject({
      total: 1,
    });
    const end = `/transfer-authorizations/${view.id}/end`;
    expect(errorCode(await call('POST', end, ids.qa!, { validTo: '2026-12-31' }))).toBe(
      'VALIDATION',
    );
    const ended = await call('POST', end, ids.qa!, {
      validTo: '2026-12-31',
      reason: 'Fin du mandat (synthétique)',
    });
    expect(m0Api.dataTransferAuthorizationViewSchema.parse(ended.json()).validTo).toBe(
      '2026-12-31',
    );
    expect((await auditOf(view.id)).map((a) => [a.action, a.reason])).toEqual([
      ['create', null],
      ['update', 'Fin du mandat (synthétique)'],
    ]);
  });
});
