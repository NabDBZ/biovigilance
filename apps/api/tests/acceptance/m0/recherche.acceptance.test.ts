// Tests d'acceptation M0 (spec §13) — recherche (lots M0-40, M0-41, M0-44).
// Titres identiques à `recherche.feature`. Données 100 % synthétiques.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m0Api, pageSchema, searchHitSchema, type UUID } from '@biovigil/contracts';
import { PrismaSearchService } from '@biovigil/search';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { reindexDocuments } from '../../../src/m0-core/search/index.js';
import { DOCUMENT_REPOSITORY } from '../../../src/m0-core/documents/index.js';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { NODE_CODE, seedDocumentFixtures, sopContent } from '../../../test/support/documents.js';
import { hasDatabase } from '../../../test/support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from '../../../test/support/platform.js';

const searchResponse = pageSchema(searchHitSchema).extend({ facets: m0Api.searchFacetsSchema });

describe.skipIf(!hasDatabase)('Fonctionnalité: Recherche', () => {
  let env: PlatformTestEnv;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    env = await createPlatformTestEnv('m041', { app: { modules: [{ manifest: M0_MANIFEST }] } });
    const fx = await seedDocumentFixtures(env.db.prisma);
    ids.writer = await env.user('pv_specialist', 'Camille Rédactrice (synthétique)');
    ids.auditor = await env.user('read_only_auditor', 'Inspecteur fictif');
    ids.colleague = await env.user('regulatory_affairs', 'Alex AR (synthétique)');
    const create = (title: string, text: string, confidentiality?: string, language = 'fr') =>
      request(server())
        .post('/api/v1/m0/documents')
        .set(env.as(ids.writer!, ['pv_specialist']))
        .send({
          type: 'sop',
          title,
          module: 'm0',
          language,
          classificationCode: NODE_CODE,
          ...(confidentiality ? { confidentiality } : {}),
          links: [{ entity: { module: 'm0', type: 'presentation', id: fx.presentationId } }],
          source: { kind: 'generated', tiptapJson: sopContent(text) },
        });
    const a = await create(
      'PNF de pharmacovigilance',
      'Gestion des déclarations de pharmacovigilance pour le méthylphénidate (synthétique).',
    );
    expect(a.status).toBe(201);
    ids.docA = a.body.id;
    const b = await create(
      'PV methylphenidate procedure',
      'Pharmacovigilance procedure for methylphenidate (synthetic).',
      undefined,
      'en',
    );
    ids.docB = b.body.id;
    const c = await create(
      'Dossier restreint',
      'Pharmacovigilance méthylphénidate, dossier restreint synthétique.',
      'restricted_pii',
    );
    expect(c.status).toBe(201);
    ids.docC = c.body.id;
    // Historique synthétique de 10 ans (autres documents, autres modules).
    const search = new PrismaSearchService({
      db: env.db.prisma,
      authz: { can: async () => true, assert: async () => undefined },
    });
    const ctx = {
      actor: {
        kind: 'system' as const,
        id: ids.writer!,
        roles: [],
        permissions: new Set<string>(),
      },
      locale: 'fr' as const,
      correlationId: 'seed',
    };
    for (let i = 0; i < 240; i += 1) {
      await search.index(ctx, {
        source: {
          module: i % 2 ? 'm1' : 'm0',
          type: i % 2 ? 'icsr_case' : 'document',
          id: crypto.randomUUID() as UUID,
        },
        title: `Rapport synthétique ${i}`,
        body:
          i % 3 ? 'Rapport périodique de pharmacovigilance.' : 'Rappel de lot, contrôle qualité.',
        language: i % 4 ? 'fr' : 'en',
        dins: [`990000${String(1 + (i % 10)).padStart(2, '0')}`],
        confidentiality: 'internal',
        requiredPermission: i % 2 ? 'm1.case.read' : 'core.document.read',
        occurredAt: new Date(Date.UTC(2017, 0, 1) + i * 15 * 86_400_000).toISOString(),
        urlPath: `/documents/${i}`,
      });
    }
  }, 240_000);

  afterAll(async () => {
    await env?.close();
  });

  it('@REQ-M0-043 Scénario: Recherche plein texte en français avec filtres', async () => {
    // Quand un utilisateur cherche "pharmacovigilance méthylphénidate" filtré par le DIN "99000001"
    const t0 = Date.now();
    const res = await request(server())
      .get('/api/v1/m0/search')
      .query({ q: 'pharmacovigilance méthylphénidate', dins: '99000001' })
      .set(env.as(ids.auditor!, ['read_only_auditor']));
    const elapsed = Date.now() - t0;
    expect(res.status).toBe(200);
    const page = searchResponse.parse(res.body);
    // Alors les résultats pertinents s'affichent en moins de 2 secondes, avec les extraits surlignés
    expect(elapsed).toBeLessThan(2000);
    const found = page.items.map((h) => h.source.id);
    expect(found).toEqual(expect.arrayContaining([ids.docA, ids.docB]));
    expect(page.items.find((h) => h.source.id === ids.docA)?.snippet).toMatch(/<b>[^<]+<\/b>/);
    // Et aucun résultat d'un document auquel il n'a pas accès n'apparaît
    expect(found).not.toContain(ids.docC);
    expect(page.items.every((h) => h.source.module === 'm0')).toBe(true);
    // Un document `restricted_pii` est indexé sans texte (titre seulement) et n'est visible
    // qu'avec le droit de démasquage (responsable PV).
    const head = await env.user('pv_head', 'Responsable PV fictif');
    const res2 = await request(server())
      .get('/api/v1/m0/search')
      .query({ q: 'dossier restreint' })
      .set(env.as(head, ['pv_head']));
    expect(searchResponse.parse(res2.body).items.map((h) => h.source.id)).toContain(ids.docC);
  });

  it('@REQ-M0-043 Scénario: Recherche sauvegardée partagée', async () => {
    const created = await request(server())
      .post('/api/v1/m0/saved-searches')
      .set(env.as(ids.writer!, ['pv_specialist']))
      .send({
        name: 'PNF méthylphénidate',
        query: { q: 'méthylphénidate', dins: ['99000001'] },
        shared: true,
      });
    expect(created.status).toBe(201);
    const listed = await request(server())
      .get('/api/v1/m0/saved-searches')
      .set(env.as(ids.colleague!, ['regulatory_affairs']));
    expect(listed.body.map((s: { id: string }) => s.id)).toContain(created.body.id);
    const del = await request(server())
      .delete(`/api/v1/m0/saved-searches/${created.body.id as string}`)
      .set(env.as(ids.colleague!, ['regulatory_affairs']));
    expect(del.status).toBe(403);
    const own = await request(server())
      .delete(`/api/v1/m0/saved-searches/${created.body.id as string}`)
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(own.status).toBe(204);
  });

  it('M0-44 : réindexation complète des documents, idempotente', async () => {
    const repo = env.app.get<DocumentRepository>(DOCUMENT_REPOSITORY);
    // Entrée retirée de l'index (simulation d'une perte d'index après restauration).
    await env.db.prisma.searchEntry.updateMany({
      where: { sourceType: 'document', sourceModule: 'm0', sourceId: ids.docA },
      data: { deletedAt: new Date() },
    });
    const report = await reindexDocuments(env.db.prisma, (tx, id) => repo.reindex(tx as never, id));
    expect(report.documents).toBe(3);
    const res = await request(server())
      .get('/api/v1/m0/search')
      .query({ q: 'déclarations' })
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(searchResponse.parse(res.body).items.map((h) => h.source.id)).toContain(ids.docA);
  });
});
