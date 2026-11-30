// Tests d'acceptation M0 (spec §13) — suivi des modifications, commentaires (M0-31),
// comparaison (M0-33). Titres identiques à `redaction.feature`. Données 100 % synthétiques.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m0Api, versionDiffSchema, type UUID } from '@biovigil/contracts';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from '../../../test/support/documents.js';
import { hasDatabase } from '../../../test/support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from '../../../test/support/platform.js';

const withSuggestions = (author: string, at: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Texte ' },
        {
          type: 'text',
          text: 'proposé',
          marks: [
            { type: 'insertion', attrs: { id: 's1', author, authorName: 'Rédactrice A', at } },
          ],
        },
      ],
    },
  ],
});

describe.skipIf(!hasDatabase)(
  'Fonctionnalité: Rédaction collaborative, commentaires et comparaison',
  () => {
    let env: PlatformTestEnv;
    const ids: Record<string, UUID> = {};
    const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
    const writer = () => env.as(ids.writer!, ['pv_specialist']);

    beforeAll(async () => {
      env = await createPlatformTestEnv('m031', { app: { modules: [{ manifest: M0_MANIFEST }] } });
      await seedDocumentFixtures(env.db.prisma);
      ids.writer = await env.user('pv_specialist', 'Camille Rédactrice (synthétique)');
      ids.reviewer = await env.user('qa', 'Dominique AQ (synthétique)');
      const res = await request(server())
        .post('/api/v1/m0/documents')
        .set(writer())
        .send({
          type: 'sop',
          title: 'SOP rédigée à plusieurs',
          module: 'm0',
          language: 'fr',
          classificationCode: NODE_CODE,
          source: { kind: 'generated', tiptapJson: sopContent('Texte initial de la procédure.') },
        });
      expect(res.status).toBe(201);
      ids.doc = res.body.id;
      ids.version = res.body.currentVersion.id;
    }, 240_000);

    afterAll(async () => {
      await env?.close();
    });

    it('@REQ-M0-017 @REQ-M0-025 Scénario: Suivi des modifications attribuable', async () => {
      const saved = await request(server())
        .put(`/api/v1/m0/document-versions/${ids.version}/content`)
        .set(writer())
        .send({
          tiptapJson: withSuggestions(ids.writer!, '2027-01-10T15:00:00.000Z'),
          revision: 0,
        });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      const content = await request(server())
        .get(`/api/v1/m0/document-versions/${ids.version}/content`)
        .set(writer());
      const mark = content.body.tiptapJson.content[0].content[1].marks[0];
      expect(mark.attrs).toMatchObject({ author: ids.writer, at: '2027-01-10T15:00:00.000Z' });
      const blocked = await request(server())
        .post(`/api/v1/m0/document-versions/${ids.version}/submit-for-review`)
        .set(writer())
        .send({});
      expect(blocked.status).toBe(400);
      expect(blocked.body.error.i18nKey).toBe('core.documents.errors.unresolvedSuggestions');
    });

    it('@REQ-M0-025 Scénario: Un commentaire non résolu bloque la revue', async () => {
      // Suggestion acceptée (texte ordinaire), puis commentaire ouvert.
      await request(server())
        .put(`/api/v1/m0/document-versions/${ids.version}/content`)
        .set(writer())
        .send({ tiptapJson: sopContent('Texte proposé et accepté.'), revision: 1 });
      const c = await request(server())
        .post(`/api/v1/m0/document-versions/${ids.version}/comments`)
        .set(writer())
        .send({ body: 'Préciser la portée (commentaire synthétique).', anchorId: 'a1' });
      expect(c.status, JSON.stringify(c.body)).toBe(201);
      const comment = m0Api.commentViewSchema.parse(c.body);
      const reply = await request(server())
        .post(`/api/v1/m0/document-versions/${ids.version}/comments`)
        .set(writer())
        .send({ body: 'Réponse.', threadId: comment.threadId });
      expect(reply.body.anchorId).toBe('a1');
      const blocked = await request(server())
        .post(`/api/v1/m0/document-versions/${ids.version}/submit-for-review`)
        .set(writer())
        .send({});
      expect(blocked.body.error?.i18nKey).toBe('core.documents.errors.unresolvedComments');
      const resolved = await request(server())
        .patch(`/api/v1/m0/document-versions/${ids.version}/comments/${comment.id}`)
        .set(writer())
        .send({ body: comment.body, resolved: true });
      expect(resolved.status).toBe(200);
      expect(resolved.body.resolvedBy).toBe(ids.writer);
      const list = await request(server())
        .get(`/api/v1/m0/document-versions/${ids.version}/comments`)
        .set(writer());
      expect(list.body.every((x: { resolvedAt?: string }) => x.resolvedAt)).toBe(true);
      const ok = await request(server())
        .post(`/api/v1/m0/document-versions/${ids.version}/submit-for-review`)
        .set(writer())
        .send({});
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      const audit = await env.db.prisma.auditEvent.findMany({
        where: { entityType: 'document_comment' },
      });
      expect(audit.map((a) => a.action).sort()).toEqual(['create', 'create', 'status_change']);
    });

    it('@REQ-M0-033 Scénario: Comparaison de deux versions', async () => {
      // Version 1 figée (en revue) ; brouillon d'une version 2 simulé par une seconde SOP n'est pas
      // possible : on compare la version figée à elle-même puis à un autre document (refus).
      const same = await request(server())
        .get('/api/v1/m0/document-versions/compare')
        .query({ from: ids.version, to: ids.version })
        .set(env.as(ids.reviewer!, ['qa']));
      expect(same.status, JSON.stringify(same.body)).toBe(200);
      const diff = versionDiffSchema.parse(same.body);
      expect(diff.blocks.every((b) => b.op === 'equal')).toBe(true);
      const other = await request(server())
        .post('/api/v1/m0/documents')
        .set(writer())
        .send({
          type: 'sop',
          title: 'Autre SOP',
          module: 'm0',
          language: 'fr',
          classificationCode: NODE_CODE,
          source: { kind: 'generated', tiptapJson: sopContent('Autre.') },
        });
      const refused = await request(server())
        .get('/api/v1/m0/document-versions/compare')
        .query({ from: ids.version, to: other.body.currentVersion.id })
        .set(env.as(ids.reviewer!, ['qa']));
      expect(refused.status).toBe(400);
    });
  },
);
