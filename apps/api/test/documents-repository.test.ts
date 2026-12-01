/**
 * Dépôt documentaire par l'API (lot M0-23) : création, numérotation métier, plan de classement,
 * confidentialité, conservation, rattachements, brouillon et révision optimiste, index de
 * recherche ; audit de chaque écriture dans sa transaction et événements `core.document*` par
 * l'outbox. Données synthétiques seulement.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { documentViewSchema, errorResponseSchema, type UUID } from '@biovigil/contracts';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';
import {
  NODE_CODE,
  seedDocumentFixtures,
  sopContent,
  type DocumentFixtures,
} from './support/documents.js';

describe.skipIf(!hasDatabase)('M0-23 dépôt documentaire', () => {
  let env: PlatformTestEnv;
  let fx: DocumentFixtures;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
  const post = (url: string, who: UUID) => request(server()).post(url).set(env.as(who));

  beforeAll(async () => {
    env = await createPlatformTestEnv('docrepo');
    fx = await seedDocumentFixtures(env.db.prisma);
    ids.writer = await env.user('pv_specialist');
    ids.reader = await env.user('regulatory_affairs');
    ids.auditor = await env.user('read_only_auditor');
  });

  afterAll(async () => {
    await env?.close();
  });

  const createSop = (title: string, text = 'Procédure synthétique de pharmacovigilance.') =>
    post('/api/v1/m0/documents', ids.writer!).send({
      type: 'sop',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      links: [
        { entity: { module: 'm0', type: 'product', id: fx.productId } },
        {
          entity: { module: 'm0', type: 'presentation', id: fx.presentationId },
          role: 'reference',
        },
      ],
      source: { kind: 'generated', tiptapJson: sopContent(text) },
    });

  it('REQ-M0-033 REQ-M0-041 REQ-M0-042 : création d’une SOP numérotée, classée, conservée 25 ans, auditée et publiée', async () => {
    const before = Date.now();
    const res = await createSop('SOP fictive de gestion des cas');
    expect(res.status).toBe(201);
    const view = documentViewSchema.parse(res.body);
    ids.sop = view.id;
    expect(view.number).toBe('BIO-SOP-PV-001');
    expect(view).toMatchObject({
      type: 'sop',
      confidentiality: 'internal',
      classificationCode: NODE_CODE,
      retentionClass: 'PV_RECORDS_25Y',
      legalHold: false,
      lifecycle: 'active',
      currentVersion: { version: '1.0', status: 'draft', renditions: [], signatures: [] },
    });
    // `steps[].id` : entité `signature_step` de l'échéance `CORE_SIGNATURE_STEP` (M0-35).
    expect(view.currentVersion.steps).toEqual([
      { id: expect.any(String), order: 1, meaning: 'reviewed', assignee: 'qa', status: 'pending' },
      {
        id: expect.any(String),
        order: 2,
        meaning: 'approved',
        assignee: 'pv_head',
        status: 'pending',
      },
    ]);
    const until = new Date(view.retentionUntil ?? 0);
    expect(until.getUTCFullYear() - new Date(before).getUTCFullYear()).toBe(25);
    expect(view.links).toHaveLength(2);

    const audit = await env.db.prisma.auditEvent.findMany({ orderBy: { seq: 'asc' } });
    expect(audit.map((e) => [e.action, e.entityType])).toEqual([
      ['create', 'document'],
      ['create', 'document_version'],
    ]);
    expect(audit[1]?.entityId).toBe(view.currentVersion.id);
    const outbox = await env.db.prisma.eventOutbox.findMany({ orderBy: { occurredAt: 'asc' } });
    expect(outbox.map((e) => e.name)).toEqual([
      'core.document.created',
      'core.document_version.created',
    ]);

    const second = await createSop('Deuxième SOP fictive');
    expect(documentViewSchema.parse(second.body).number).toBe('BIO-SOP-PV-002');
    const report = await post('/api/v1/m0/documents', ids.writer!).send({
      type: 'report',
      title: 'Rapport fictif',
      module: 'm0',
      language: 'en',
      classificationCode: NODE_CODE,
      source: { kind: 'blank' },
    });
    expect(report.status).toBe(201);
    expect(documentViewSchema.parse(report.body).number).toMatch(/^BIO-DOC-\d{4}-000001$/);
  });

  it('REQ-M0-041 : index de recherche (produits, DIN, texte) et lecture filtrée par ACL', async () => {
    const entry = await env.db.prisma.searchEntry.findFirstOrThrow({
      where: { sourceType: 'document', sourceId: ids.sop },
    });
    expect(entry).toMatchObject({
      docType: 'sop',
      status: 'draft',
      dins: [fx.din],
      productIds: [fx.productId],
      requiredPermission: 'core.document.read',
      urlPath: `/documents/${ids.sop}`,
    });
    expect(entry.title).toBe('BIO-SOP-PV-001 SOP fictive de gestion des cas');
    expect(entry.body).toContain('pharmacovigilance');
    const ctx = {
      actor: {
        kind: 'user' as const,
        id: ids.reader!,
        roles: [],
        permissions: new Set<string>(),
      },
      locale: 'fr' as const,
      correlationId: 'corr-search',
    };
    const repository = env.app.get<DocumentRepository>('biovigil:api:DocumentRepository');
    const hits = await repository.search(ctx, { q: 'procédures pharmacovigilance' });
    expect(hits.map((h) => h.number)).toContain('BIO-SOP-PV-001');

    const byEntity = await request(server())
      .get(`/api/v1/m0/documents?entityModule=m0&entityType=product&entityId=${fx.productId}`)
      .set(env.as(ids.reader!));
    expect(byEntity.status).toBe(200);
    expect((byEntity.body.items as { number: string }[]).map((d) => d.number).sort()).toEqual([
      'BIO-SOP-PV-001',
      'BIO-SOP-PV-002',
    ]);
    const filtered = await request(server())
      .get('/api/v1/m0/documents?type=report&status=draft')
      .set(env.as(ids.reader!));
    expect((filtered.body.items as unknown[]).length).toBe(1);
    const got = await request(server())
      .get(`/api/v1/m0/documents/${ids.sop}`)
      .set(env.as(ids.auditor!));
    expect(got.status).toBe(200);
  });

  it('REQ-M0-017 REQ-M0-018 REQ-M0-021 : brouillon enregistré avec révision optimiste, chaque point de sauvegarde audité', async () => {
    const doc = documentViewSchema.parse(
      (await request(server()).get(`/api/v1/m0/documents/${ids.sop}`).set(env.as(ids.writer!)))
        .body,
    );
    const url = `/api/v1/m0/document-versions/${doc.currentVersion.id}/content`;
    const ok = await request(server())
      .put(url)
      .set(env.as(ids.writer!))
      .send({ tiptapJson: sopContent('Version révisée synthétique.'), revision: 0 });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ revision: 1 });
    const stale = await request(server())
      .put(url)
      .set(env.as(ids.writer!))
      .send({ tiptapJson: sopContent('Autre texte.'), revision: 0 });
    expect(stale.status).toBe(409);
    expect(errorResponseSchema.parse(stale.body).error.code).toBe('CONFLICT');
    const invalid = await request(server())
      .put(url)
      .set(env.as(ids.writer!))
      .send({ tiptapJson: { type: 'doc', content: [{ type: 'script' }] }, revision: 1 });
    expect(invalid.status).toBe(400);
    const forbidden = await request(server())
      .put(url)
      .set(env.as(ids.auditor!))
      .send({ tiptapJson: sopContent('x'), revision: 1 });
    expect(forbidden.status).toBe(403);
    const updates = await env.db.prisma.auditEvent.findMany({
      where: { entityId: doc.currentVersion.id, action: 'update' },
    });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ reason: 'draft_checkpoint', actorId: ids.writer });
    expect(JSON.stringify(updates[0]?.after)).not.toContain('Version révisée');

    const early = await post(`/api/v1/m0/documents/${ids.sop}/versions`, ids.writer!).send({
      kind: 'minor',
      changeReason: 'Trop tôt',
    });
    expect(early.status).toBe(409);
    expect(errorResponseSchema.parse(early.body).error.code).toBe('INVALID_STATE');
  });

  it('REQ-M0-041 REQ-M0-018 : rattachement et retrait (motif obligatoire), audités et publiés', async () => {
    const entity = { module: 'm0', type: 'product', id: fx.productId };
    const linked = await post(`/api/v1/m0/documents/${ids.sop}/links`, ids.writer!).send({
      entity,
      role: 'evidence',
    });
    expect(linked.status).toBe(204);
    const again = await post(`/api/v1/m0/documents/${ids.sop}/links`, ids.writer!).send({
      entity,
      role: 'evidence',
    });
    expect(again.status).toBe(204);
    const unknownType = await post(`/api/v1/m0/documents/${ids.sop}/links`, ids.writer!).send({
      entity: { module: 'm0', type: 'inconnu', id: fx.productId },
      role: 'subject',
    });
    expect(unknownType.status).toBe(400);
    const noReason = await request(server())
      .delete(`/api/v1/m0/documents/${ids.sop}/links`)
      .set(env.as(ids.writer!))
      .send({ entity });
    expect(noReason.status).toBe(400);
    const removed = await request(server())
      .delete(`/api/v1/m0/documents/${ids.sop}/links`)
      .set(env.as(ids.writer!))
      .send({ entity, reason: 'Rattachement erroné (synthétique)' });
    expect(removed.status).toBe(204);
    const events = await env.db.prisma.auditEvent.findMany({
      where: { entityId: ids.sop, action: { in: ['link', 'unlink'] } },
      orderBy: { seq: 'asc' },
    });
    expect(events.map((e) => e.action)).toEqual(['link', 'unlink']);
    expect(events[1]?.reason).toBe('Rattachement erroné (synthétique)');
    const linkedEvents = await env.db.prisma.eventOutbox.count({
      where: { name: 'core.document.linked' },
    });
    expect(linkedEvents).toBe(1);
    const view = documentViewSchema.parse(
      (await request(server()).get(`/api/v1/m0/documents/${ids.sop}`).set(env.as(ids.writer!)))
        .body,
    );
    expect(view.links.some((l) => l.entity.type === 'product')).toBe(false);
    // Suppression logique (contrats 0.3.0) : la ligne reste, avec l'auteur et le motif du retrait.
    const kept = await env.db.prisma.documentLink.findMany({
      where: { documentId: ids.sop, entityType: 'product', entityId: entity.id },
    });
    expect(kept.length).toBeGreaterThan(0);
    for (const k of kept) {
      expect(k).toMatchObject({
        deletedBy: ids.writer,
        deleteReason: 'Rattachement erroné (synthétique)',
      });
      expect(k.deletedAt).toBeInstanceOf(Date);
    }
    // Un nouveau rattachement réactive la ligne (audité et annoncé).
    const relinked = await post(`/api/v1/m0/documents/${ids.sop}/links`, ids.writer!).send({
      entity,
      role: 'evidence',
    });
    expect(relinked.status).toBe(204);
    const active = await env.db.prisma.documentLink.findMany({
      where: { documentId: ids.sop, entityType: 'product', entityId: entity.id, deletedAt: null },
    });
    expect(active.map((l) => l.linkRole)).toEqual(['evidence']);
    expect(
      (
        await env.db.prisma.auditEvent.findMany({
          where: { entityId: ids.sop, action: { in: ['link', 'unlink'] } },
          orderBy: { seq: 'asc' },
        })
      ).map((e) => e.action),
    ).toEqual(['link', 'unlink', 'link']);
  });

  it('REQ-M0-060 REQ-M0-063 : confidentialité (jamais sous le nœud), restricted_pii non indexé et refusé à l’inspecteur', async () => {
    const lower = await post('/api/v1/m0/documents', ids.writer!).send({
      type: 'report',
      title: 'Rapport fictif restreint',
      module: 'm0',
      language: 'fr',
      confidentiality: 'internal',
      classificationCode: 'PV-RESTR',
      source: { kind: 'blank' },
    });
    expect(lower.status).toBe(400);
    const pii = await post('/api/v1/m0/documents', ids.writer!).send({
      type: 'report',
      title: 'Rapport fictif PII',
      module: 'm1',
      language: 'fr',
      confidentiality: 'restricted_pii',
      classificationCode: 'PV-RESTR',
      source: { kind: 'generated', tiptapJson: sopContent('CANARI-PII-0001') },
    });
    expect(pii.status).toBe(201);
    const id = documentViewSchema.parse(pii.body).id;
    const entry = await env.db.prisma.searchEntry.findFirstOrThrow({ where: { sourceId: id } });
    expect(entry.body).toBe('');
    const denied = await request(server())
      .get(`/api/v1/m0/documents/${id}`)
      .set(env.as(ids.auditor!));
    expect(denied.status).toBe(403);
    const list = await request(server()).get('/api/v1/m0/documents').set(env.as(ids.auditor!));
    expect((list.body.items as { id: string }[]).some((d) => d.id === id)).toBe(false);
    const create = await post('/api/v1/m0/documents', ids.auditor!).send({
      type: 'report',
      title: 'x',
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      source: { kind: 'blank' },
    });
    expect(create.status).toBe(403);
    const audit = await env.db.prisma.auditEvent.findMany();
    expect(JSON.stringify(audit.map((e) => [e.before, e.after, e.reason]))).not.toContain(
      'CANARI-PII-0001',
    );
  });
});
