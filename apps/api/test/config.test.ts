/**
 * Lot M0-50 : paramètres, flags (valeur prudente du manifeste) et maîtrise des changements à
 * deux personnes (REQ-M0-005) ; inventaire avec migrations (REQ-M0-003). Données synthétiques.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defineManifest, m0Api, type UUID } from '@biovigil/contracts';
import { z } from 'zod';
import { prudentFlagDefault } from '../src/m0-core/config/index.js';
import { M0_MANIFEST } from '../src/m0-core/platform/index.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';

describe('valeurs prudentes de M0', () => {
  it('séparation des tâches activée, jours ouvrables, report et courriel désactivés', () => {
    expect(prudentFlagDefault('sod.requester_cannot_approve')).toBe(true);
    expect(prudentFlagDefault('sod.nouveau')).toBe(true);
    expect(prudentFlagDefault('deadlines.business_days.M1_X')).toBe(false);
    expect(prudentFlagDefault('deadlines.holiday_extension.M1_X')).toBe(false);
    expect(prudentFlagDefault('notifications.email_enabled')).toBe(false);
  });
});

/** Module factice qui déclare un flag à valeur prudente non booléenne et un flag vrai. */
const FAKE_MANIFEST = defineManifest({
  module: 'm4',
  contractsVersion: '^0.3.0',
  permissions: [],
  entityTypes: [],
  deadlineRules: [],
  events: [],
  featureFlags: [
    {
      key: 'm4.loss_threshold_strict',
      prudentDefault: true,
      descriptionKey: 'm4.flags.loss_threshold_strict',
      approverRole: 'qp_rsd',
      openQuestion: 'QO-86',
    },
    {
      key: 'm4.report_format',
      prudentDefault: 'pdf',
      descriptionKey: 'm4.flags.report_format',
      approverRole: 'qp_rsd',
    },
  ],
});

describe.skipIf(!hasDatabase)('M0-50 : paramètres et flags sur PostgreSQL', () => {
  let env: PlatformTestEnv;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    env = await createPlatformTestEnv('m050', {
      app: { modules: [{ manifest: M0_MANIFEST }, { manifest: FAKE_MANIFEST }] },
    });
    ids.admin = await env.user('admin_system');
    ids.qa = await env.user('qa');
    ids.qa2 = await env.user('qa');
    // Une personne qui propose (admin_system) et pourrait approuver (qa) : séparation des tâches.
    ids.both = await env.user('admin_system');
    await env.db.prisma.userRoleAssignment.create({
      data: {
        userId: ids.both,
        roleCode: 'qa',
        validFrom: new Date('2026-01-01T00:00:00Z'),
        requestedBy: ids.both,
        approvedBy: '019acb00-0000-7000-8000-0000000fffff',
      },
    });
  }, 120_000);

  afterAll(async () => {
    await env?.close();
  });

  it('GET /feature-flags : valeurs prudentes du manifeste et de M0', async () => {
    const res = await request(server())
      .get('/api/v1/m0/feature-flags')
      .set(env.as(ids.qa!, ['qa']));
    expect(res.status).toBe(200);
    const flags = z.array(m0Api.featureFlagViewSchema).parse(res.body);
    const byKey = new Map(flags.map((f) => [f.key, f]));
    expect(byKey.get('m4.loss_threshold_strict')).toMatchObject({
      enabled: true,
      prudentDefault: true,
      ownerModule: 'm4',
    });
    expect(byKey.get('m4.report_format')?.prudentDefault).toBe('pdf');
    expect(byKey.get('notifications.email_enabled')?.enabled).toBe(false);
    expect(byKey.get('sod.requester_cannot_approve')?.enabled).toBe(true);
  });

  it('REQ-M0-005 : proposer puis approuver par une seconde personne ; le demandeur ne peut approuver', async () => {
    const proposed = await request(server())
      .post('/api/v1/m0/config-changes')
      .set(env.as(ids.admin!, ['admin_system']))
      .send({
        target: { kind: 'setting', key: 'session.idle_timeout_minutes' },
        proposed: 10,
        reason: 'Durcissement de la session (synthétique)',
      });
    expect(proposed.status).toBe(201);
    const change = m0Api.configChangeViewSchema.parse(proposed.body);
    expect(change).toMatchObject({ status: 'proposed', current: 15, proposed: 10 });

    // Une seconde demande sur la même clé est refusée tant que la première est ouverte.
    const dup = await request(server())
      .post('/api/v1/m0/config-changes')
      .set(env.as(ids.admin!, ['admin_system']))
      .send({
        target: { kind: 'setting', key: 'session.idle_timeout_minutes' },
        proposed: 5,
        reason: 'Doublon (synthétique)',
      });
    expect(dup.status).toBe(409);

    // Valeur hors bornes refusée.
    const invalid = await request(server())
      .post('/api/v1/m0/config-changes')
      .set(env.as(ids.admin!, ['admin_system']))
      .send({
        target: { kind: 'setting', key: 'esign.max_auth_age_seconds' },
        proposed: 3600,
        reason: 'Hors bornes (synthétique)',
      });
    expect(invalid.status).toBe(400);

    const approved = await request(server())
      .post(`/api/v1/m0/config-changes/${change.id}/approve`)
      .set(env.as(ids.qa!, ['qa']))
      .send({ reason: 'Revue AQ (synthétique)' });
    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ status: 'applied', approvedBy: ids.qa });

    const settings = await request(server())
      .get('/api/v1/m0/settings')
      .set(env.as(ids.admin!, ['admin_system']));
    expect(settings.body['session.idle_timeout_minutes']).toBe(10);

    const audit = await env.db.prisma.auditEvent.findMany({ where: { entityId: change.id } });
    expect(audit.map((a) => a.action).sort()).toEqual(['config_change', 'create']);
    const outbox = await env.db.prisma.eventOutbox.findMany({
      where: { name: 'core.config.changed' },
    });
    expect(outbox).toHaveLength(1);
  });

  it('REQ-M0-005 : flag d’un module ; nature imposée par la valeur prudente ; autoapprobation refusée', async () => {
    const wrongKind = await request(server())
      .post('/api/v1/m0/config-changes')
      .set(env.as(ids.admin!, ['admin_system']))
      .send({
        target: { kind: 'flag', key: 'm4.report_format' },
        proposed: true,
        reason: 'Nature incorrecte (synthétique)',
      });
    expect(wrongKind.status).toBe(400);

    const proposed = await request(server())
      .post('/api/v1/m0/config-changes')
      .set(env.as(ids.both!, ['qa', 'admin_system']))
      .send({
        target: { kind: 'flag', key: 'm4.loss_threshold_strict' },
        proposed: false,
        reason: 'Réponse à la QO-86 (synthétique)',
      });
    expect(proposed.status).toBe(201);
    const self = await request(server())
      .post(`/api/v1/m0/config-changes/${proposed.body.id as string}/approve`)
      .set(env.as(ids.both!, ['qa', 'admin_system']))
      .send({ reason: 'Autoapprobation (synthétique)' });
    expect(self.status).toBe(403);
    const ok = await request(server())
      .post(`/api/v1/m0/config-changes/${proposed.body.id as string}/approve`)
      .set(env.as(ids.qa2!, ['qa']))
      .send({ reason: 'Seconde personne (synthétique)' });
    expect(ok.status).toBe(200);
    const flags = await request(server())
      .get('/api/v1/m0/feature-flags')
      .set(env.as(ids.qa!, ['qa']));
    const flag = (flags.body as { key: string; enabled: boolean; prudentDefault: unknown }[]).find(
      (f) => f.key === 'm4.loss_threshold_strict',
    );
    expect(flag).toMatchObject({ enabled: false, prudentDefault: true });
  });

  it('rejet audité ; liste filtrée par état', async () => {
    const proposed = await request(server())
      .post('/api/v1/m0/config-changes')
      .set(env.as(ids.admin!, ['admin_system']))
      .send({
        target: { kind: 'flag', key: 'notifications.email_enabled' },
        proposed: true,
        reason: 'Activer le courriel (synthétique)',
      });
    const rejected = await request(server())
      .post(`/api/v1/m0/config-changes/${proposed.body.id as string}/reject`)
      .set(env.as(ids.qa!, ['qa']))
      .send({ reason: 'QO-52 non résolue (synthétique)' });
    expect(rejected.body.status).toBe('rejected');
    const list = await request(server())
      .get('/api/v1/m0/config-changes?status=rejected')
      .set(env.as(ids.admin!, ['admin_system']));
    expect(list.body.items.map((c: { id: string }) => c.id)).toEqual([proposed.body.id]);
  });

  it('REQ-M0-003 : inventaire avec les migrations appliquées', async () => {
    const res = await request(server())
      .get('/api/v1/m0/system/info')
      .set(env.as(ids.admin!, ['admin_system']));
    expect(res.status).toBe(200);
    const info = m0Api.systemInfoResponseSchema.parse(res.body);
    expect(info.migrations.length).toBeGreaterThan(0);
    expect(info.migrations[0]).toMatch(/0001_core/);
  });
});
