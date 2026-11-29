// Tests d'acceptation M0 (spec §13) — piste d'audit et espace inspecteur (lot M0-22).
// Titres identiques à `audit-inspection.feature`. Données 100 % synthétiques.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditEventViewSchema, m0Api, type UUID } from '@biovigil/contracts';
import { z } from 'zod';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { auditReviewSampleSchema, sampleOf } from '../../../src/m0-core/inspection/index.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from '../../../test/support/documents.js';
import { hasDatabase } from '../../../test/support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from '../../../test/support/platform.js';

describe('échantillon (sans base)', () => {
  it('REQ-M0-024 : tirage reproductible, sans remise, ordre conservé', () => {
    const items = Array.from({ length: 100 }, (_, i) => i);
    const a = sampleOf(items, 10, 42);
    expect(a).toEqual(sampleOf(items, 10, 42));
    expect(new Set(a).size).toBe(10);
    expect([...a].sort((x, y) => x - y)).toEqual(a);
    expect(sampleOf(items, 10, 43)).not.toEqual(a);
  });
});

describe.skipIf(!hasDatabase)("Fonctionnalité: Piste d'audit et espace inspecteur", () => {
  let env: PlatformTestEnv;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    env = await createPlatformTestEnv('m022', { app: { modules: [{ manifest: M0_MANIFEST }] } });
    await seedDocumentFixtures(env.db.prisma);
    ids.qa = await env.user('qa', 'Dominique AQ (synthétique)');
    ids.writer = await env.user('pv_specialist', 'Camille Rédactrice (synthétique)');
    ids.inspector = await env.user('read_only_auditor', 'Inspecteur fictif');
    ids.outsider = await env.user('pv_specialist', 'Autre rédacteur');
    const doc = await request(server())
      .post('/api/v1/m0/documents')
      .set(env.as(ids.writer!, ['pv_specialist']))
      .send({
        type: 'sop',
        title: 'SOP synthétique inspectée',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Texte initial.') },
      });
    expect(doc.status).toBe(201);
    ids.doc = doc.body.id;
    ids.version = doc.body.currentVersion.id;
    await request(server())
      .put(`/api/v1/m0/document-versions/${ids.version}/content`)
      .set(env.as(ids.writer!, ['pv_specialist']))
      .send({ tiptapJson: sopContent('Texte révisé.'), revision: 0 });
  }, 240_000);

  afterAll(async () => {
    await env?.close();
  });

  it("@REQ-M0-023 @REQ-M0-047 Scénario: Export de la piste d'audit pour un inspecteur", async () => {
    // Étant donné une session d'inspection ouverte pour un compte "read_only_auditor" valide 10 jours
    const now = Date.now();
    const tooLong = await request(server())
      .post('/api/v1/m0/inspection-sessions')
      .set(env.as(ids.qa!, ['qa']))
      .send({
        authority: 'Santé Canada — inspection BPV (synthétique)',
        inspectorUserIds: [ids.inspector],
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 30 * 86_400_000).toISOString(),
      });
    expect(tooLong.status).toBe(400);
    const notInspector = await request(server())
      .post('/api/v1/m0/inspection-sessions')
      .set(env.as(ids.qa!, ['qa']))
      .send({
        authority: 'Santé Canada',
        inspectorUserIds: [ids.outsider],
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 86_400_000).toISOString(),
      });
    expect(notInspector.status).toBe(400);
    const opened = await request(server())
      .post('/api/v1/m0/inspection-sessions')
      .set(env.as(ids.qa!, ['qa']))
      .send({
        authority: 'Santé Canada — inspection BPV (synthétique)',
        inspectorUserIds: [ids.inspector],
        startsAt: new Date(now - 60_000).toISOString(),
        endsAt: new Date(now + 9 * 86_400_000).toISOString(),
      });
    expect(opened.status).toBe(201);
    const session = m0Api.inspectionSessionViewSchema.parse(opened.body);

    // Quand l'inspecteur exporte l'historique d'un document
    const inspector = env.as(ids.inspector!, ['read_only_auditor']);
    const history = await request(server())
      .get(`/api/v1/m0/audit-events/entity/m0/document_version/${ids.version}`)
      .set(inspector);
    expect(history.status).toBe(200);
    const events = z.array(auditEventViewSchema).parse(history.body);
    // Alors l'export présente, en ordre chronologique, chaque changement de façon lisible
    expect(events.length).toBeGreaterThanOrEqual(2);
    const seqs = events.map((e) => BigInt(e.seq));
    expect([...seqs].sort((a, b) => (a < b ? -1 : 1))).toEqual(seqs);
    expect(events.some((e) => e.action === 'update' && e.changes.length > 0)).toBe(true);
    const exported = await request(server())
      .post(`/api/v1/m0/inspection-sessions/${session.id}/audit-exports`)
      .set(inspector)
      .send({
        filter: { entity: { module: 'm0', type: 'document_version', id: ids.version } },
        format: 'csv',
      });
    expect(exported.status).toBe(201);
    // Et l'export est ajouté aux éléments remis de la session d'inspection
    const mine = await request(server()).get('/api/v1/m0/inspection-sessions/mine').set(inspector);
    const remis = mine.body[0].itemsProvided as { exportId?: string; by: string }[];
    expect(remis).toEqual([
      expect.objectContaining({ exportId: exported.body.exportId, by: ids.inspector }),
    ]);
    const audit = await env.db.prisma.auditEvent.findMany({
      where: { action: 'export', actorId: ids.inspector },
    });
    expect(audit).toHaveLength(1);
    // L'inspecteur est en lecture seule : aucune écriture documentaire, aucune gestion de session.
    const write = await request(server())
      .put(`/api/v1/m0/document-versions/${ids.version}/content`)
      .set(inspector)
      .send({ tiptapJson: sopContent('Tentative.'), revision: 1 });
    expect(write.status).toBe(403);
    const close = await request(server())
      .post(`/api/v1/m0/inspection-sessions/${session.id}/close`)
      .set(inspector);
    expect(close.status).toBe(403);
    // Un autre utilisateur ne voit pas la session.
    const other = await request(server())
      .get(`/api/v1/m0/inspection-sessions/${session.id}`)
      .set(env.as(ids.outsider!, ['pv_specialist']));
    expect(other.status).toBe(403);
    const closed = await request(server())
      .post(`/api/v1/m0/inspection-sessions/${session.id}/close`)
      .set(env.as(ids.qa!, ['qa']));
    expect(closed.status).toBe(200);
    expect(closed.body.closedAt).toBeDefined();
    const late = await request(server())
      .post(`/api/v1/m0/inspection-sessions/${session.id}/audit-exports`)
      .set(inspector)
      .send({ filter: {}, format: 'jsonl' });
    expect(late.status).toBe(409);
  });

  it("@REQ-M0-024 Scénario: Revue de la piste d'audit", async () => {
    const from = new Date(Date.now() - 86_400_000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    const res = await request(server())
      .get('/api/v1/m0/audit-review/sample')
      .query({ from, to, size: 3, seed: 7 })
      .set(env.as(ids.qa!, ['qa']));
    expect(res.status).toBe(200);
    const sample = auditReviewSampleSchema.parse(res.body);
    expect(sample.population).toBeGreaterThan(3);
    expect(sample.sample).toHaveLength(3);
    expect(sample.seed).toBe(7);
    const again = await request(server())
      .get('/api/v1/m0/audit-review/sample')
      .query({ from, to, size: 3, seed: 7 })
      .set(env.as(ids.qa!, ['qa']));
    expect(again.body.sample.map((e: { id: string }) => e.id)).toEqual(
      sample.sample.map((e) => e.id),
    );
    expect(sample.targeted.map((t) => t.action)).toContain('view_pii');
  });
});
