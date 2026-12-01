/**
 * M0-19 contre PostgreSQL : consultation paginée et filtrée, historique, journal des connexions,
 * export d'inspection et endpoints REST (module Nest autonome) — REQ-M0-015, REQ-M0-019,
 * REQ-M0-021, REQ-M0-023, REQ-M0-060.
 */
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  coreExportGenerated,
  m0Api,
  MASKED_VALUE,
  auditEventViewSchema,
  chainVerificationResultSchema,
  pageSchema,
  type EntityRef,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { AuditApiModule, AuditController } from '../src/api/nest.js';
import { AuditHttpHandlers } from '../src/api/handlers.js';
import { csvCell, renderAuditExport } from '../src/query/export.js';
import { hasDatabase } from './db.js';
import { auditEnv, inTx, type AuditEnv } from './env.js';
import { CANARY, entity } from './helpers.js';

describe.skipIf(!hasDatabase)('Audit : consultation et API REST (PostgreSQL)', () => {
  let env: AuditEnv;
  let writer: RequestContext;
  let qa: RequestContext;
  let caseRef: EntityRef;
  let presentation: EntityRef;

  beforeAll(async () => {
    env = await auditEnv('query', 4);
    writer = env.core.context({ actor: { roles: ['pv_head'], id: crypto.randomUUID() as UUID } });
    qa = env.core.context({ actor: { roles: ['qa'] } });
    caseRef = entity('synthetic_case', 'm1');
    presentation = entity('presentation', 'm0');
    await inTx(env.prisma, (tx) =>
      env.service.record(
        { ...writer, tx },
        {
          action: 'create',
          entity: caseRef,
          after: { status: 'draft', patient: { initials: CANARY, age: 40 } },
        },
      ),
    );
    await inTx(env.prisma, (tx) =>
      env.service.record(
        { ...writer, tx },
        {
          action: 'update',
          entity: caseRef,
          before: { status: 'draft', patient: { initials: CANARY } },
          after: { status: 'final', patient: { initials: 'ZZ' } },
          reason: 'Correction synthétique',
        },
      ),
    );
    for (let i = 0; i < 5; i++) {
      await inTx(env.prisma, (tx) =>
        env.service.record(
          { ...qa, tx },
          { action: 'status_change', entity: presentation, after: { i } },
        ),
      );
    }
    await env.db.pg.query(
      `INSERT INTO auth_events (type, user_id, session_id, ip_address, user_agent, session_duration_sec)
       VALUES ('login_failure', $1, NULL, '10.0.0.1', 'agent-synthétique', NULL),
              ('login_failure', $1, NULL, '10.0.0.1', 'agent-synthétique', NULL),
              ('login_success', $1, 's1', '10.0.0.1', 'agent-synthétique', NULL),
              ('logout', $1, 's1', '10.0.0.1', 'agent-synthétique', 1800)`,
      [writer.actor.id],
    );
  });

  afterAll(async () => {
    await env?.close();
  });

  it('REQ-M0-019 REQ-M0-021 REQ-M0-060 : historique reconstitué, valeurs avant/après, PII masquées', async () => {
    const history = await env.service.history(qa, caseRef);
    expect(history.map((h) => h.action)).toEqual(['create', 'update']);
    const upd = history[1]!;
    expect(upd).toMatchObject({ reason: 'Correction synthétique', actor: { id: writer.actor.id } });
    expect(upd.changes).toEqual([
      { path: 'patient.initials', before: MASKED_VALUE, after: MASKED_VALUE },
      { path: 'status', before: 'draft', after: 'final' },
    ]);
    expect(history[0]!.changes).toContainEqual({ path: 'patient.age', before: null, after: 40 });
    expect(JSON.stringify(history)).not.toContain(CANARY);
    for (const h of history) auditEventViewSchema.parse(h);
    expect(upd.prevHash).toBe(history[0]!.hash);
  });

  it('pagination par curseur et filtres (entité, module, acteur, actions, période)', async () => {
    const p1 = await env.service.query(qa, { module: 'm0' }, { limit: 2 });
    expect(p1.total).toBe(5);
    expect(p1.items.map((i) => i.seq)).toEqual(['3', '4']);
    const p2 = await env.service.query(qa, { module: 'm0' }, { limit: 2, cursor: p1.nextCursor! });
    const p3 = await env.service.query(qa, { module: 'm0' }, { limit: 2, cursor: p2.nextCursor! });
    expect([...p2.items, ...p3.items].map((i) => i.seq)).toEqual(['5', '6', '7']);
    expect(p3.nextCursor).toBeUndefined();
    expect((await env.service.query(qa, { actorId: writer.actor.id }, {})).total).toBe(2);
    expect((await env.service.query(qa, { actions: ['update', 'create'] }, {})).total).toBe(2);
    expect((await env.service.query(qa, { entity: presentation }, {})).total).toBe(5);
    expect((await env.service.query(qa, { from: '2999-01-01T00:00:00Z' }, {})).total).toBe(0);
    expect((await env.service.query(qa, { to: '2999-01-01T00:00:00Z' }, {})).total).toBe(7);
    await expect(env.service.query(qa, {}, { cursor: 'abc' })).rejects.toThrow('VALIDATION');
    await expect(env.service.query(qa, {}, { limit: 500 })).rejects.toThrow('VALIDATION');
    await expect(env.service.query(qa, { bogus: 1 } as never, {})).rejects.toThrow('VALIDATION');
  });

  it('REQ-M0-015 : journal des connexions, sans adresse IP ni agent utilisateur', async () => {
    const page = await env.service.authEvents(qa, { userId: writer.actor.id }, { limit: 3 });
    expect(page.total).toBe(4);
    expect(page.items.map((i) => i.type)).toEqual([
      'login_failure',
      'login_failure',
      'login_success',
    ]);
    const rest = await env.service.authEvents(qa, {}, { cursor: page.nextCursor! });
    expect(rest.items).toEqual([
      expect.objectContaining({ type: 'logout', sessionId: 's1', sessionDurationSec: 1800 }),
    ]);
    expect(JSON.stringify([page, rest])).not.toMatch(/10\.0\.0\.1|agent-synth/);
    for (const i of page.items) m0Api.authEventViewSchema.parse(i);
    expect((await env.service.authEvents(qa, { types: ['login_failure'] }, {})).total).toBe(2);
    await expect(
      env.service.authEvents(env.core.context({ actor: { roles: ['executive_reader'] } }), {}, {}),
    ).rejects.toThrow('FORBIDDEN');
    await expect(env.service.authEvents(qa, { types: ['x' as never] }, {})).rejects.toThrow(
      'VALIDATION',
    );
  });

  it('REQ-M0-023 : export CSV d’inspection déposé, audité et annoncé, sans PII', async () => {
    const { exportId } = await env.service.exportForInspection(qa, { entity: caseRef }, 'csv');
    const gen = env.core.events.published(coreExportGenerated.name);
    expect(gen.at(-1)?.payload).toMatchObject({ exportId, kind: 'audit' });
    const evt = (await env.service.query(qa, { actions: ['export'] }, {})).items.find(
      (i) => i.entity.id === exportId,
    );
    expect(evt).toBeDefined();
    const { rows } = await env.db.pg.query<{ metadata: { fileId: string } }>(
      'SELECT metadata FROM audit_events WHERE entity_id = $1',
      [exportId],
    );
    const meta = rows[0]!.metadata;
    expect(evt?.metadata).toMatchObject({ format: 'csv', count: 2 });
    expect(meta).toMatchObject({ format: 'csv', count: 2 });
    const file = await env.core.storage.get(qa, meta.fileId as UUID);
    const csv = Buffer.from(await new Response(file.stream).arrayBuffer()).toString('utf8');
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(csv).toContain('Correction synthétique');
    expect(csv).not.toContain(CANARY);
    await expect(env.service.exportForInspection(qa, {}, 'pdf')).rejects.toThrow('INVALID_STATE');
    await expect(env.service.exportForInspection(qa, {}, 'xml' as never)).rejects.toThrow(
      'VALIDATION',
    );
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(renderAuditExport([], 'jsonl')).toBe('');
  });

  it('endpoints REST via le module Nest autonome (validation, accès, schémas de sortie)', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        AuditApiModule.forRoot({
          service: env.service,
          contextResolver: (req) => (req as { ctx?: RequestContext }).ctx,
        }),
      ],
    }).compile();
    const api = moduleRef.get(AuditController);
    const req = { ctx: qa };
    const page = await api.listAuditEvents(req, {
      entityModule: 'm1',
      entityType: 'synthetic_case',
      entityId: caseRef.id,
      actions: 'create,update',
      limit: '1',
    });
    pageSchema(auditEventViewSchema).parse(page);
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe(page.items[0]!.seq);
    await expect(api.listAuditEvents(req, { entityModule: 'm1' })).rejects.toThrow('VALIDATION');
    await expect(api.listAuditEvents(req, { limit: '0' })).rejects.toThrow('VALIDATION');
    const hist = await api.getEntityAuditHistory(req, {
      module: 'm1',
      type: 'synthetic_case',
      id: caseRef.id,
    });
    expect(hist).toHaveLength(2);
    await expect(
      api.getEntityAuditHistory(req, { module: 'mx', type: 't', id: 'x' }),
    ).rejects.toThrow('VALIDATION');
    const verified = await api.verifyAuditChain(req, { fromSeq: '1', toSeq: '3' });
    expect(chainVerificationResultSchema.parse(verified)).toMatchObject({
      ok: true,
      checkedTo: '3',
    });
    await expect(api.verifyAuditChain(req, { fromSeq: -1 })).rejects.toThrow('VALIDATION');
    await expect(api.verifyAuditChain({ ctx: writer }, {})).rejects.toThrow('FORBIDDEN');
    const exp = await api.exportAuditEvents(req, { filter: {}, format: 'jsonl' });
    m0Api.exportAcceptedResponseSchema.parse(exp);
    const auth = await api.listAuthEvents(req, { types: 'logout,login_success', limit: '10' });
    expect(auth.total).toBe(2);
    await expect(api.listAuditEvents({}, {})).rejects.toThrow('FORBIDDEN');
    // Les gestionnaires seuls (sans Nest) : même comportement.
    const handlers = new AuditHttpHandlers(env.service);
    expect((await handlers.listAuditEvents(qa, {})).total).toBeGreaterThan(0);
    await moduleRef.close();
  });
});
