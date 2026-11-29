/**
 * Intégration D1 : manifeste de M0 (types d'entités des paquets du socle, règles `CORE_*`,
 * événements `core.*`) validé au démarrage ; référentiels (M0-42) et tâches (M0-46) montés par
 * l'application, sur l'audit et le bus réels, et servis dans l'OpenAPI. Données synthétiques.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CORE_DEADLINE_RULES, type UUID } from '@biovigil/contracts';
import { ManifestRegistry } from '../src/m0-core/manifest-loader/index.js';
import { M0_ENTITY_TYPES, M0_MANIFEST } from '../src/m0-core/platform/index.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';
import { NODE_CODE, seedDocumentFixtures, sopContent } from './support/documents.js';

const ADDRESS = { line1: '1 rue Fictive', city: 'Montréal', province: 'QC', country: 'CA' };

describe('INT-D1 : manifeste de M0', () => {
  it('valide, sans doublon de type d’entité, avec les règles CORE_* et les types du socle', () => {
    const registry = new ManifestRegistry([M0_MANIFEST]);
    expect(registry.modules()).toEqual(['m0']);
    const keys = M0_ENTITY_TYPES.map((t) => `${t.module}:${t.type}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const type of ['task', 'product', 'person', 'signature', 'document_version', 'user']) {
      expect(registry.entityType('m0', type), type).toBeDefined();
    }
    // PII des personnes (Loi 25) : nom et courriel professionnel.
    expect(registry.entityType('m0', 'person')?.piiPaths).toEqual(['fullName', 'workEmail']);
    expect(M0_MANIFEST.deadlineRules.map((r) => r.code)).toEqual(
      CORE_DEADLINE_RULES.map((r) => r.code),
    );
  });
});

describe.skipIf(!hasDatabase)(
  'INT-D1 : référentiels, tâches, échéances et notifications montés par l’application',
  () => {
    let env: PlatformTestEnv;
    const ids: Record<string, UUID> = {};
    const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

    beforeAll(async () => {
      env = await createPlatformTestEnv('intd1', {
        app: {
          modules: [{ manifest: M0_MANIFEST }],
          referentials: true,
          tasks: true,
          deadlines: true,
          notifications: true,
        },
      });
      await seedDocumentFixtures(env.db.prisma);
      ids.ra = await env.user('regulatory_affairs');
      ids.qa = await env.user('qa');
      ids.writer = await env.user('pv_specialist');
    }, 120_000);

    afterAll(async () => {
      await env?.close();
    });

    it('REQ-M0-018 : création d’un référentiel auditée ; file du jour ; routes ajoutées à l’OpenAPI', async () => {
      const org = await request(server())
        .post('/api/v1/m0/referentials/organization')
        .set(env.as(ids.ra!, ['regulatory_affairs']))
        .send({
          data: {
            legalName: 'Laboratoire Fictif inc.',
            neq: '1234567890',
            address: ADDRESS,
            countryCode: 'CA',
            provinceCode: 'QC',
            roles: ['licensor'],
          },
        });
      expect(org.status).toBe(201);
      const audit = await env.db.prisma.auditEvent.findMany({ where: { entityId: org.body.id } });
      expect(audit.map((a) => [a.entityType, a.action])).toEqual([['organization', 'create']]);

      const today = await request(server())
        .get('/api/v1/m0/tasks/today')
        .set(env.as(ids.qa!, ['qa']));
      expect(today.status).toBe(200);
      expect(today.body).toMatchObject({ overdueCount: 0, page: { items: [] } });

      const openapi = await request(server()).get('/api/v1/openapi.json');
      const paths = Object.keys((openapi.body as { paths: Record<string, unknown> }).paths);
      expect(paths).toEqual(
        expect.arrayContaining([
          '/api/v1/m0/tasks/today',
          '/api/v1/m0/holidays/changes',
          '/api/v1/m0/referentials/presentation/{id}/din-status',
        ]),
      );
    });

    it('REQ-M0-033 : échéances réelles — CORE_SIGNATURE_STEP planifiée à la soumission en revue ; notifications', async () => {
      const rules = await request(server())
        .get('/api/v1/m0/deadline-rules')
        .set(env.as(ids.qa!, ['qa']));
      expect(rules.status).toBe(200);
      expect((rules.body as { code: string }[]).map((r) => r.code)).toContain(
        'CORE_SIGNATURE_STEP',
      );
      const created = await request(server())
        .post('/api/v1/m0/documents')
        .set(env.as(ids.writer!, ['pv_specialist']))
        .send({
          type: 'sop',
          title: 'SOP fictive à échéance',
          module: 'm0',
          language: 'fr',
          classificationCode: NODE_CODE,
          source: { kind: 'generated', tiptapJson: sopContent('Procédure synthétique.') },
        });
      expect(created.status).toBe(201);
      const versionId = created.body.currentVersion.id as string;
      const review = await request(server())
        .post(`/api/v1/m0/document-versions/${versionId}/submit-for-review`)
        .set(env.as(ids.writer!, ['pv_specialist']));
      expect(review.status).toBe(200);
      const rows = await env.db.prisma.deadline.findMany({
        where: { ruleCode: 'CORE_SIGNATURE_STEP' },
      });
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.status === 'open')).toBe(true);
      const list = await request(server())
        .get('/api/v1/m0/deadlines?module=m0')
        .set(env.as(ids.qa!, ['qa']));
      expect(list.status).toBe(200);
      expect(list.body.items.length).toBeGreaterThanOrEqual(1);
      const inbox = await request(server())
        .get('/api/v1/m0/notifications')
        .set(env.as(ids.qa!, ['qa']));
      expect(inbox.status).toBe(200);
      const openapi = await request(server()).get('/api/v1/openapi.json');
      expect(Object.keys(openapi.body.paths)).toContain('/api/v1/m0/deadlines');

      // Règle du contrat (M0-45) : 3 jours civils, preuve « signature apposée » ; l'échéance
      // d'une étape remise à zéro par un retrait est close (preuve `entity_state`, écart
      // provisoire : demande `2026-11-29-m0-signature-step-preuve`).
      const rule = (rules.body as { code: string; computation: unknown; evidenceKinds: string[] }[])
        .filter((r) => r.code === 'CORE_SIGNATURE_STEP')
        .at(0);
      expect(rule?.computation).toEqual({ kind: 'calendar_days', days: 3 });
      expect(rule?.evidenceKinds).toEqual(['document_signed', 'entity_state']);
      const withdrawn = await request(server())
        .post(`/api/v1/m0/document-versions/${versionId}/reject`)
        .set(env.as(ids.writer!, ['pv_specialist']))
        .send({ reason: 'Retrait par l’auteur pour correction (fictif)' });
      expect(withdrawn.status).toBe(200);
      const closed = await env.db.prisma.deadline.findMany({
        where: { ruleCode: 'CORE_SIGNATURE_STEP' },
      });
      expect(closed.every((r) => r.status !== 'open')).toBe(true);
    });
  },
);
