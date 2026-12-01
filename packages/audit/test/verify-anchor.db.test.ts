/**
 * M0-19 contre PostgreSQL : vérification de la chaîne, ancrage WORM, tâches planifiées
 * (REQ-M0-020, REQ-M0-022, REQ-M0-051).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  coreAuditChainVerificationFailed,
  coreAuditChainVerified,
  type RequestContext,
} from '@biovigil/contracts';
import { computeAuditHash } from '../src/record/canonical.js';
import {
  auditAnchorJob,
  auditSystemContext,
  auditVerifyJob,
  AUDIT_JOBS,
} from '../src/anchor/jobs.js';
import { anchorDocumentSchema, AUDIT_ANCHOR_PREFIX } from '../src/anchor/anchorer.js';
import { AUDIT_VERIFY_CRON } from '../src/verify/verifier.js';
import { hasDatabase } from './db.js';
import { auditEnv, inTx, tamper, type AuditEnv } from './env.js';
import { CANARY, entity, readChain } from './helpers.js';

async function write(env: AuditEnv, n: number, ctx: RequestContext): Promise<void> {
  const e = entity();
  for (let i = 0; i < n; i++) {
    await inTx(env.prisma, (tx) =>
      env.service.record({ ...ctx, tx }, { action: 'status_change', entity: e, after: { i } }),
    );
  }
}

/** Réécrit la chaîne à partir de `fromSeq` avec des hachages cohérents (attaquant averti). */
async function rewriteConsistently(env: AuditEnv, fromSeq: number): Promise<void> {
  const rows = await readChain(env.db.pg);
  let prev = rows[fromSeq - 2]?.hash ?? '0'.repeat(64);
  await env.db.pg.query('BEGIN');
  await env.db.pg.query('ALTER TABLE audit_events DISABLE TRIGGER audit_events_append_only');
  for (const r of rows.slice(fromSeq - 1)) {
    const reason = r.seq === String(fromSeq) ? 'réécriture synthétique' : r.reason;
    const hash = computeAuditHash({
      seq: BigInt(r.seq),
      at: r.at,
      actorType: r.actor_type,
      actorId: r.actor_id,
      onBehalfOfId: r.on_behalf_of_id,
      action: r.action as never,
      module: r.module as never,
      entityType: r.entity_type,
      entityId: r.entity_id,
      before: r.before as never,
      after: r.after as never,
      changedPaths: r.changed_paths ?? [],
      reason,
      approvedBy: r.approved_by,
      correlationId: r.correlation_id,
      prevHash: prev,
      schemaVersion: r.schema_version,
      metadata: (r.metadata ?? null) as never,
    });
    await env.db.pg.query(
      'UPDATE audit_events SET reason = $2, prev_hash = $3, hash = $4 WHERE seq = $1',
      [r.seq, reason, prev, hash],
    );
    prev = hash;
  }
  await env.db.pg.query('ALTER TABLE audit_events ENABLE TRIGGER audit_events_append_only');
  await env.db.pg.query('COMMIT');
}

describe.skipIf(!hasDatabase)('Audit : vérification et ancrage (PostgreSQL)', () => {
  let env: AuditEnv;
  let ctx: RequestContext;
  beforeEach(async () => {
    env = await auditEnv('verify', 4);
    ctx = env.core.context({ actor: { roles: ['pv_head'] } });
  });
  afterEach(async () => {
    await env.close();
  });

  it('REQ-M0-020 REQ-M0-022 : 1 000 événements, altération directe en base → premier seq rompu et événement publié', async () => {
    await write(env, 1000, ctx);
    const qa = env.core.context({ actor: { roles: ['qa'] } });
    const ok = await env.service.verifyAndReport(qa);
    expect(ok).toEqual({ ok: true, checkedFrom: '1', checkedTo: '1000', anchorsMatched: 0 });
    expect(env.core.events.published(coreAuditChainVerified.name).at(-1)?.payload).toEqual({
      fromSeq: '1',
      toSeq: '1000',
    });
    // M0 §12.1 (contrats 0.3.0) : la vérification et son résultat sont consignés (`verify_chain`),
    // à la suite de l'intervalle vérifié (seq 1001).
    const consigned = (await env.service.query(qa, { actions: ['verify_chain'] }, {})).items;
    expect(consigned).toHaveLength(1);
    expect(consigned[0]).toMatchObject({
      seq: '1001',
      entity: { module: 'm0', type: 'audit_chain' },
      metadata: { fromSeq: '1', toSeq: '1000', ok: true, anchorsMatched: 0 },
    });
    await tamper(env, `UPDATE audit_events SET after = '{"i": 9999}'::jsonb WHERE seq = $1`, [
      '437',
    ]);
    const res = await env.service.verifyAndReport(qa);
    expect(res).toMatchObject({ ok: false, firstBrokenSeq: '437' });
    const failed = env.core.events.published(coreAuditChainVerificationFailed.name);
    expect(failed).toHaveLength(1);
    expect(failed[0]!.payload).toEqual({ fromSeq: '1', toSeq: '1001', firstBrokenSeq: '437' });
    // Intervalle : avant la rupture, la chaîne est valide ; à partir d'elle, non.
    expect((await env.service.verifyChain({ toSeq: 436n })).ok).toBe(true);
    expect(await env.service.verifyChain({ fromSeq: 437n, toSeq: 500n })).toMatchObject({
      ok: false,
      checkedFrom: '437',
      checkedTo: '500',
      firstBrokenSeq: '437',
    });
    // Le hachage stocké de 437 n'a pas changé : la suite de la chaîne reste cohérente.
    expect((await env.service.verifyChain({ fromSeq: 438n })).ok).toBe(true);
    // Sans `core.audit.verify_chain` : refus.
    await expect(env.service.verifyAndReport(ctx)).rejects.toThrow('FORBIDDEN');
    await expect(env.service.verifyChain({ fromSeq: 5n, toSeq: 2n })).rejects.toThrow('VALIDATION');
  }, 120_000);

  it('REQ-M0-022 : suppression d’un événement et chaîne vide', async () => {
    expect(await env.service.verifyChain()).toEqual({
      ok: true,
      checkedFrom: '0',
      checkedTo: '0',
      anchorsMatched: 0,
    });
    await write(env, 10, ctx);
    await tamper(env, 'DELETE FROM audit_events WHERE seq = $1', ['4']);
    expect(await env.service.verifyChain()).toMatchObject({ ok: false, firstBrokenSeq: '4' });
  });

  it('REQ-M0-022 : ancrage WORM horaire, idempotent, vérifié contre le document WORM', async () => {
    await write(env, 5, ctx);
    const first = await env.service.anchorHead(auditSystemContext('t'));
    expect(first.verification.ok).toBe(true);
    expect(first.anchor).toMatchObject({ upToSeq: 5n });
    expect((await env.service.anchorHead(auditSystemContext('t'))).anchor).toBeNull();
    const fileId = first.anchor!.fileId as never;
    const head = env.core.storage.head(fileId);
    expect(head?.filename).toBe(`${AUDIT_ANCHOR_PREFIX}5-${first.anchor!.lastHash}.json`);
    expect(head?.retainUntil && head.retainUntil > '2050-01-01').toBe(true);
    // WORM : ni écrasement ni suppression avant l'échéance.
    await expect(env.core.storage.remove(ctx, fileId)).rejects.toThrow('RETENTION_HOLD');
    await expect(env.core.storage.overwrite(ctx, fileId, new Uint8Array([1]))).rejects.toThrow(
      'RETENTION_HOLD',
    );
    const doc = anchorDocumentSchema.parse(
      JSON.parse(
        Buffer.from(
          await new Response((await env.core.storage.get(ctx, fileId)).stream).arrayBuffer(),
        ).toString('utf8'),
      ),
    );
    expect(doc).toMatchObject({ upToSeq: '5', lastHash: first.anchor!.lastHash });
    const { rows } = await env.db.pg.query(
      'SELECT up_to_seq::text AS s, last_hash, object_key FROM audit_anchors',
    );
    expect(rows).toEqual([{ s: '5', last_hash: first.anchor!.lastHash, object_key: fileId }]);

    await write(env, 3, ctx);
    const second = await auditAnchorJob.run(env.service);
    expect(second.anchor).toMatchObject({ upToSeq: 8n });
    expect(await env.service.verifyChain()).toEqual({
      ok: true,
      checkedFrom: '1',
      checkedTo: '8',
      anchorsMatched: 2,
    });
  });

  it('REQ-M0-022 : l’ancrage porte sur la vraie tête au-delà de 9 événements (tri numérique de seq)', async () => {
    // Régression : `ORDER BY seq` désignait l'alias texte `seq::text` ; la « tête » d'une chaîne
    // de 10 à 89 événements était alors « 9 » et l'ancrage cessait d'avancer.
    await write(env, 9, ctx);
    expect((await env.service.anchorHead(auditSystemContext('t'))).anchor).toMatchObject({
      upToSeq: 9n,
    });
    await write(env, 3, ctx);
    const second = await env.service.anchorHead(auditSystemContext('t'));
    expect(second.anchor).toMatchObject({ upToSeq: 12n });
    const rows = await readChain(env.db.pg);
    expect(second.anchor!.lastHash).toBe(rows[11]!.hash);
    expect(await env.service.verifyChain()).toEqual({
      ok: true,
      checkedFrom: '1',
      checkedTo: '12',
      anchorsMatched: 2,
    });
  });

  it('REQ-M0-022 : un document d’ancrage introuvable fait échouer la vérification (fermeture prudente)', async () => {
    // Cas de la base de démo partagée entre arbres de travail : la chaîne est intègre, mais le
    // document WORM de l'ancrage vit dans le stockage objet d'une autre extraction. La
    // vérification ne peut pas garantir les événements couverts : elle échoue au premier seq.
    await write(env, 4, ctx);
    await env.service.anchorHead(auditSystemContext('t'));
    await env.db.pg.query('UPDATE audit_anchors SET object_key = $1', [
      '019acb00-0000-7000-8000-00000000dead',
    ]);
    // Hors de l'intervalle ancré, la chaîne elle-même est intègre.
    expect(await env.service.verifier.verify({ toSeq: 3n })).toMatchObject({ ok: true });
    expect(await env.service.verifyChain()).toMatchObject({
      ok: false,
      firstBrokenSeq: '1',
      anchorsMatched: 0,
    });
  });

  it('REQ-M0-022 : une réécriture cohérente de la chaîne est détectée par l’ancrage WORM', async () => {
    await write(env, 6, ctx);
    await env.service.anchorHead(auditSystemContext('t')); // ancre seq 6
    await write(env, 4, ctx);
    await env.service.anchorHead(auditSystemContext('t')); // ancre seq 10
    await rewriteConsistently(env, 3);
    // Sans ancrage, la chaîne réécrite paraît valide…
    const blind = await env.service.verifier.verify({ toSeq: 5n });
    expect(blind.ok).toBe(true);
    // …mais l'ancrage WORM à seq 6 ne concorde plus : rupture au premier seq non garanti.
    expect(await env.service.verifyChain()).toMatchObject({
      ok: false,
      firstBrokenSeq: '1',
      anchorsMatched: 0,
    });
    // Une ligne `audit_anchors` modifiée en même temps ne trompe pas : le document WORM fait foi.
    const rows = await readChain(env.db.pg);
    await env.db.pg.query('UPDATE audit_anchors SET last_hash = $1 WHERE up_to_seq = 6', [
      rows[5]!.hash,
    ]);
    expect((await env.service.verifyChain()).ok).toBe(false);
    // Une chaîne rompue n'est pas ancrée.
    await write(env, 1, ctx);
    const cycle = await env.service.anchorHead(auditSystemContext('t'));
    expect(cycle.anchor).toBeNull();
    expect(cycle.verification.ok).toBe(false);
  });

  it('REQ-M0-022 : troncature de la queue après un ancrage', async () => {
    await write(env, 4, ctx);
    await env.service.anchorHead(auditSystemContext('t'));
    await tamper(env, 'DELETE FROM audit_events WHERE seq >= $1', ['3']);
    expect(await env.service.verifyChain()).toMatchObject({ ok: false, firstBrokenSeq: '3' });
  });

  it('REQ-M0-061 : après effacement cryptographique, la chaîne reste vérifiable et les PII illisibles', async () => {
    const e = entity('synthetic_case', 'm1');
    await inTx(env.prisma, (tx) =>
      env.service.record(
        { ...ctx, tx },
        { action: 'create', entity: e, after: { patient: { initials: CANARY } } },
      ),
    );
    const { rows } = await env.db.pg.query<{ after: { patient: { initials: { $enc: string } } } }>(
      'SELECT after FROM audit_events WHERE entity_id = $1',
      [e.id],
    );
    const env1 = rows[0]!.after.patient.initials;
    expect(await env.security.sealer.open(e, env1 as never)).toBe(CANARY);
    await env.security.encryption.shred(e, '0190b000-0000-7000-8000-0000000000ee' as never);
    await expect(env.security.sealer.open(e, env1 as never)).rejects.toThrow('INVALID_STATE');
    expect((await env.service.verifyChain()).ok).toBe(true);
    const history = await env.service.history(env.core.context({ actor: { roles: ['qa'] } }), e);
    expect(history[0]!.changes).toEqual([
      { path: 'patient.initials', before: '«masqué»', after: '«masqué»' },
    ]);
  });

  it('tâches planifiées : vérification quotidienne à 02:00 HE, système sans permission', async () => {
    expect(AUDIT_VERIFY_CRON).toBe('0 2 * * *');
    expect(AUDIT_JOBS.map((j) => [j.name, j.timezone])).toEqual([
      ['audit-chain-anchor', 'America/Toronto'],
      ['audit-chain-verify', 'America/Toronto'],
    ]);
    await write(env, 2, ctx);
    expect((await auditVerifyJob.run(env.service)).ok).toBe(true);
    expect(env.core.events.published(coreAuditChainVerified.name)).toHaveLength(1);
  });
});
