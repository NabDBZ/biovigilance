/**
 * Défauts de la démo D1 corrigés (lot « M0 suite ») : gabarits et champs fusionnés servis par
 * l'API réelle (`GET /templates`, `GET /merge-fields`), résolution des champs fusionnés par
 * l'adaptateur Prisma `PrismaM0MergeSources` à la soumission, et nom imprimé de l'acteur dans
 * l'historique d'audit. Données synthétiques.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEventViewSchema, m0Api, type UUID } from '@biovigil/contracts';
import { z } from 'zod';
import { PrismaM0MergeSources } from '../src/m0-core/documents/index.js';
import { userDisplayNameResolver } from '../src/m0-core/platform/index.js';
import { SYSTEM_ACTOR_ID } from '@biovigil/events';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';
import {
  NODE_CODE,
  seedDocumentFixtures,
  sopContent,
  type DocumentFixtures,
} from './support/documents.js';

describe('nom affiché des acteurs (sans base)', () => {
  it('acteur système, utilisateur connu (avec cache) et identifiant inconnu', async () => {
    let calls = 0;
    const db = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          calls++;
          return where.id.endsWith('1') ? { displayName: 'Personne Fictive' } : null;
        },
      },
    } as never;
    const resolve = userDisplayNameResolver(db);
    expect(await resolve(SYSTEM_ACTOR_ID)).toBe('BioVigil (système)');
    const known = '0190a000-0000-7000-8000-000000000011' as UUID;
    expect(await resolve(known)).toBe('Personne Fictive');
    expect(await resolve(known)).toBe('Personne Fictive');
    expect(calls).toBe(1);
    expect(await resolve('0190a000-0000-7000-8000-000000000022' as UUID)).toBe(
      'acteur …000000000022',
    );
  });
});

describe.skipIf(!hasDatabase)('D1 : gabarits, champs fusionnés et audit nominatif', () => {
  let env: PlatformTestEnv;
  let fx: DocumentFixtures;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    env = await createPlatformTestEnv('d1defects');
    fx = await seedDocumentFixtures(env.db.prisma);
    ids.writer = await env.user('pv_specialist', 'Camille Rédactrice (synthétique)');
    ids.ra = await env.user('regulatory_affairs', 'Sam Gabarits (synthétique)');
    ids.qa = await env.user('qa', 'Dominique AQ (synthétique)');
  }, 120_000);

  afterAll(async () => {
    await env?.close();
  });

  it('REQ-M0-033 : GET /merge-fields liste les champs de M0, filtrables par espace de noms', async () => {
    const all = await request(server())
      .get('/api/v1/m0/merge-fields')
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(all.status).toBe(200);
    const fields = z.array(m0Api.mergeFieldViewSchema).parse(all.body);
    const keys = fields.map((f) => f.key);
    expect(keys).toContain('product.brand_name');
    expect(keys).toContain('doc.number');
    const product = await request(server())
      .get('/api/v1/m0/merge-fields?namespace=product')
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(product.body.every((f: { namespace: string }) => f.namespace === 'product')).toBe(true);
  });

  it('REQ-M0-033 : POST puis GET /templates ; un type autre que template est refusé', async () => {
    const created = await request(server())
      .post('/api/v1/m0/templates')
      .set(env.as(ids.ra!, ['regulatory_affairs']))
      .send({
        type: 'template',
        title: 'Gabarit synthétique',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Gabarit') },
      });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const refused = await request(server())
      .post('/api/v1/m0/templates')
      .set(env.as(ids.ra!, ['regulatory_affairs']))
      .send({
        type: 'sop',
        title: 'Pas un gabarit',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Gabarit') },
      });
    expect(refused.status).toBe(400);
    const list = await request(server())
      .get('/api/v1/m0/templates')
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(list.status).toBe(200);
    const templates = z.array(m0Api.templateViewSchema).parse(list.body);
    expect(templates.map((t) => t.documentId)).toEqual([created.body.id]);
    expect(templates[0]?.status).toBe('draft');
  });

  it('PrismaM0MergeSources lit le produit, la présentation et la version', async () => {
    const sources = new PrismaM0MergeSources({ db: env.db.prisma });
    expect((await sources.getProduct(fx.productId as UUID)).brandName).toBe(
      'Bio-Produit fictif ER',
    );
    expect((await sources.getPresentation(fx.presentationId as UUID)).din).toBe(fx.din);
    expect(await sources.getUserDisplayName(ids.writer!)).toBe('Camille Rédactrice (synthétique)');
  });

  it('REQ-M0-034 : soumission d’un brouillon à champs fusionnés : instantané résolu ; audit nominatif', async () => {
    const created = await request(server())
      .post('/api/v1/m0/documents')
      .set(env.as(ids.writer!, ['pv_specialist']))
      .send({
        type: 'sop',
        title: 'SOP synthétique à champs fusionnés',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        links: [{ entity: { module: 'm0', type: 'product', id: fx.productId } }],
        source: {
          kind: 'generated',
          tiptapJson: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', text: 'Produit : ' },
                  {
                    type: 'mergeField',
                    attrs: { key: 'product.brand_name', fallback: null, locked: false },
                  },
                ],
              },
            ],
          },
        },
      });
    expect(created.status).toBe(201);
    const versionId = created.body.currentVersion.id as string;
    const submitted = await request(server())
      .post(`/api/v1/m0/document-versions/${versionId}/submit-for-review`)
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(submitted.status).toBe(200);
    const content = await request(server())
      .get(`/api/v1/m0/document-versions/${versionId}/content`)
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(content.body.mergeSnapshot?.['product.brand_name']?.value).toBe('Bio-Produit fictif ER');

    const history = await request(server())
      .get(`/api/v1/m0/audit-events/entity/m0/document/${created.body.id as string}`)
      .set(env.as(ids.qa!, ['qa']));
    expect(history.status).toBe(200);
    const events = z.array(auditEventViewSchema).parse(history.body);
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => e.actor.displayName === 'Camille Rédactrice (synthétique)')).toBe(
      true,
    );
  });
});
