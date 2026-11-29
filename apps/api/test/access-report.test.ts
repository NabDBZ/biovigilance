/**
 * Lot M0-14 : utilisateurs et rapport des personnes autorisées (REQ-M0-012), daté, exporté en
 * CSV et audité. Données synthétiques.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { m0Api, pageSchema, type UUID } from '@biovigil/contracts';
import { assignmentState, csvCell } from '../src/m0-core/access-report/index.js';
import { M0_MANIFEST } from '../src/m0-core/platform/index.js';
import { hasDatabase } from './support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from './support/platform.js';

describe('rapport d’accès (sans base)', () => {
  it('cellules CSV échappées et formules neutralisées', () => {
    expect(csvCell('simple')).toBe('simple');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('dit "oui"')).toBe('"dit ""oui"""');
    expect(csvCell('=SOMME(A1)')).toBe("'=SOMME(A1)");
  });

  it('état d’une attribution : révoquée, expirée, en attente (privilégiée), active', () => {
    const now = new Date('2026-11-29T12:00:00Z');
    const past = new Date('2026-11-01T00:00:00Z');
    expect(assignmentState({ approvedBy: 'x', revokedAt: past, validTo: null }, now, false)).toBe(
      'revoked',
    );
    expect(assignmentState({ approvedBy: 'x', revokedAt: null, validTo: past }, now, false)).toBe(
      'expired',
    );
    expect(assignmentState({ approvedBy: null, revokedAt: null, validTo: null }, now, true)).toBe(
      'pending_approval',
    );
    expect(assignmentState({ approvedBy: null, revokedAt: null, validTo: null }, now, false)).toBe(
      'active',
    );
  });
});

describe.skipIf(!hasDatabase)('M0-14 : utilisateurs et rapport d’accès', () => {
  let env: PlatformTestEnv;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];

  beforeAll(async () => {
    env = await createPlatformTestEnv('m014', { app: { modules: [{ manifest: M0_MANIFEST }] } });
    ids.admin = await env.user('admin_system', 'Lou Administration (synthétique)');
    ids.qa = await env.user('qa', 'Dominique AQ (synthétique)');
    ids.writer = await env.user('pv_specialist', 'Camille Rédactrice (synthétique)');
  }, 120_000);

  afterAll(async () => {
    await env?.close();
  });

  it('GET /users : réservé à l’administration ; rôles et états', async () => {
    const denied = await request(server())
      .get('/api/v1/m0/users')
      .set(env.as(ids.qa!, ['qa']));
    expect(denied.status).toBe(403);
    const res = await request(server())
      .get('/api/v1/m0/users')
      .set(env.as(ids.admin!, ['admin_system']));
    expect(res.status).toBe(200);
    const page = pageSchema(m0Api.userViewSchema).parse(res.body);
    const writer = page.items.find((u) => u.id === ids.writer);
    expect(writer?.roles.map((r) => [r.roleCode, r.state])).toEqual([['pv_specialist', 'active']]);
    const one = await request(server())
      .get(`/api/v1/m0/users/${ids.writer!}`)
      .set(env.as(ids.admin!, ['admin_system']));
    expect(one.body.displayName).toBe('Camille Rédactrice (synthétique)');
  });

  it('REQ-M0-012 : rapport CSV daté des personnes autorisées, export audité ; PDF refusé', async () => {
    const res = await request(server())
      .get('/api/v1/m0/access-report?format=csv')
      .set(env.as(ids.qa!, ['qa']));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/biovigil-acces-\d{4}-\d{2}-\d{2}\.csv/);
    const text = res.text.replace(/^\uFEFF/, '');
    const lines = text.trim().split('\r\n');
    expect(lines[0]).toMatch(/^# BioVigil : personnes autorisées au \d{4}-/);
    expect(lines[1]).toBe(
      'user_id,display_name,email,status,role,valid_from,valid_to,approved_by,last_login_at',
    );
    expect(lines.some((l) => l.includes('Camille Rédactrice (synthétique)'))).toBe(true);
    const audit = await env.db.prisma.auditEvent.findMany({
      where: { action: 'export', actorId: ids.qa },
    });
    expect(audit).toHaveLength(1);

    const pdf = await request(server())
      .get('/api/v1/m0/access-report?format=pdf')
      .set(env.as(ids.qa!, ['qa']));
    expect(pdf.status).toBe(400);
    const denied = await request(server())
      .get('/api/v1/m0/access-report')
      .set(env.as(ids.writer!, ['pv_specialist']));
    expect(denied.status).toBe(403);
  });
});
