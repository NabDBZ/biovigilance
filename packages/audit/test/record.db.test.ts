/**
 * M0-17 contre PostgreSQL : écriture chaînée dans la transaction métier (REQ-M0-017 à
 * REQ-M0-022, REQ-M0-060).
 */
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isBiovigilError, type TxClient } from '@biovigil/contracts';
import { AUDIT_METADATA_KEY } from '../src/record/recorder.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './db.js';
import {
  actor,
  CANARY,
  context,
  entity,
  firstBrokenSeq,
  readChain,
  recorderFor,
} from './helpers.js';

const CONCURRENT_WRITES = Number(process.env.AUDIT_CONCURRENCY_WRITES ?? 10_000);
const POOL = 16;

describe.skipIf(!hasDatabase)('Audit : écriture chaînée (PostgreSQL)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let audit: ReturnType<typeof recorderFor>;

  /** Écriture métier synthétique + audit dans la même transaction Prisma. */
  const writePresentation = (
    ctx: ReturnType<typeof context>,
    id: string,
    marketedOn: string,
    opts: { fail?: boolean; reason?: string; before?: string } = {},
  ) =>
    prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(
          `INSERT INTO synthetic_presentations (id, din, marketed_on) VALUES ($1::uuid, '99000001', $2::date)
           ON CONFLICT (id) DO UPDATE SET marketed_on = EXCLUDED.marketed_on`,
          id,
          marketedOn,
        );
        const ref = await audit.recorder.record(
          { ...ctx, tx: tx as unknown as TxClient },
          {
            action: opts.before ? 'update' : 'create',
            entity: { module: 'm0', type: 'presentation', id: id as never },
            ...(opts.before ? { before: { din: '99000001', marketedOn: opts.before } } : {}),
            after: { din: '99000001', marketedOn },
            ...(opts.reason ? { reason: opts.reason } : {}),
          },
        );
        if (opts.fail) throw new Error('annulation synthétique');
        return ref;
      },
      { maxWait: 120_000, timeout: 120_000 },
    );

  beforeAll(async () => {
    db = await createScratchDb('record');
    const url = new URL(db.url);
    url.searchParams.set('connection_limit', String(POOL));
    prisma = new PrismaClient({ datasourceUrl: url.toString() });
    audit = recorderFor(prisma);
    await db.pg.query(
      `CREATE TABLE synthetic_presentations (id uuid PRIMARY KEY, din text NOT NULL, marketed_on date)`,
    );
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('REQ-M0-020 : refuse un enregistrement hors transaction (ctx.tx absent ou client racine)', async () => {
    const ctx = context();
    for (const tx of [undefined, prisma, {}]) {
      const err = await audit.recorder
        .record({ ...ctx, tx: tx as unknown as TxClient }, { action: 'create', entity: entity() })
        .catch((e: unknown) => e);
      expect(isBiovigilError(err) && err.code).toBe('INVALID_STATE');
    }
  });

  it('REQ-M0-018 REQ-M0-019 REQ-M0-021 : modification d’une entité réglementée avec et sans motif', async () => {
    const ctx = context(actor(['ra_specialist' as never]));
    const id = crypto.randomUUID();
    await writePresentation(ctx, id, '2027-01-15');
    const err = await writePresentation(ctx, id, '2027-02-01', { before: '2027-01-15' }).catch(
      (e: unknown) => e,
    );
    expect(isBiovigilError(err) && err.code).toBe('REASON_REQUIRED');
    // L'écriture métier a été annulée avec l'audit.
    const { rows: biz } = await db.pg.query(
      'SELECT marketed_on::text AS d FROM synthetic_presentations WHERE id = $1',
      [id],
    );
    expect(biz).toEqual([{ d: '2027-01-15' }]);
    const ref = await writePresentation(ctx, id, '2027-02-01', {
      before: '2027-01-15',
      reason: "Correction selon l'avis de commercialisation",
    });
    expect(ref.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(ref.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const { rows } = await db.pg.query(
      `SELECT action, before, after, changed_paths, reason, actor_id::text AS actor_id,
              actor_type::text AS actor_type, session_id, correlation_id, at
         FROM audit_events WHERE entity_id = $1 ORDER BY seq`,
      [id],
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      action: 'update',
      before: { din: '99000001', marketedOn: '2027-01-15' },
      after: { din: '99000001', marketedOn: '2027-02-01' },
      changed_paths: ['marketedOn'],
      reason: "Correction selon l'avis de commercialisation",
      actor_id: ctx.actor.id,
      actor_type: 'user',
      session_id: 'sess-synthetic',
      correlation_id: ctx.correlationId,
    });
    expect(rows[1].at).toBeInstanceOf(Date);
    // Un motif blanc ne compte pas ; une entité non réglementée n'en exige pas.
    const tx = (fn: (t: TxClient) => Promise<unknown>) =>
      prisma.$transaction((t) => fn(t as unknown as TxClient));
    await expect(
      tx((t) =>
        audit.recorder.record(
          { ...ctx, tx: t },
          { action: 'soft_delete', entity: entity(), reason: '  ' },
        ),
      ),
    ).rejects.toThrow('REASON_REQUIRED');
    await tx((t) =>
      audit.recorder.record({ ...ctx, tx: t }, { action: 'update', entity: entity('note') }),
    );
    await expect(
      tx((t) =>
        audit.recorder.record({ ...ctx, tx: t }, { action: 'create', entity: entity('inconnu') }),
      ),
    ).rejects.toThrow('VALIDATION');
    await expect(
      tx((t) =>
        audit.recorder.record({ ...ctx, tx: t }, { action: 'purge' as never, entity: entity() }),
      ),
    ).rejects.toThrow('VALIDATION');
    await expect(
      tx((t) =>
        audit.recorder.record(
          { ...ctx, tx: t },
          { action: 'create', entity: entity(), after: { [AUDIT_METADATA_KEY]: 1 } },
        ),
      ),
    ).rejects.toThrow('VALIDATION');
  });

  it('REQ-M0-060 : PII chiffrées en enveloppe avant le hachage ; métadonnées sans PII', async () => {
    const ctx = context();
    const e = entity('synthetic_case', 'm1');
    await prisma.$transaction((t) =>
      audit.recorder.record(
        { ...ctx, tx: t as unknown as TxClient },
        {
          action: 'create',
          entity: e,
          after: { status: 'draft', patient: { initials: CANARY }, reporter: { email: CANARY } },
          metadata: { source: 'synthetic' },
        },
      ),
    );
    const { rows } = await db.pg.query<{
      after: Record<string, unknown>;
      metadata: Record<string, unknown> | null;
      schema_version: number;
      changed_paths: string[];
      t: string;
    }>(
      'SELECT after, metadata, schema_version, changed_paths, to_jsonb(a)::text AS t FROM audit_events a WHERE entity_id = $1',
      [e.id],
    );
    expect(rows[0]!.t).not.toContain(CANARY);
    expect(rows[0]!.after.status).toBe('draft');
    expect((rows[0]!.after.patient as Record<string, unknown>).initials).toMatchObject({
      $enc: expect.any(String),
      kid: expect.any(String),
    });
    // Contrats 0.3.0 : colonne `metadata` (forme 2 du hachage), plus sous `after.$metadata`.
    expect(rows[0]!.metadata).toEqual({ source: 'synthetic' });
    expect(rows[0]!.schema_version).toBe(2);
    expect(rows[0]!.after[AUDIT_METADATA_KEY]).toBeUndefined();
    expect(rows[0]!.changed_paths).toEqual(['patient.initials', 'reporter.email', 'status']);
    // Métadonnées portant un champ PII : refusées sans renvoyer la valeur.
    const err = await prisma
      .$transaction((t) =>
        audit.recorder.record(
          { ...ctx, tx: t as unknown as TxClient },
          { action: 'export', entity: e, metadata: { patientName: CANARY } },
        ),
      )
      .catch((x: unknown) => x);
    expect(isBiovigilError(err) && err.code).toBe('VALIDATION');
    expect(JSON.stringify(err)).not.toContain(CANARY);
  });

  it("n'écrit rien si la transaction métier est annulée ; aucun trou de séquence", async () => {
    const ctx = context();
    const before = await readChain(db.pg);
    await expect(
      writePresentation(ctx, crypto.randomUUID(), '2027-03-01', { fail: true }),
    ).rejects.toThrow('annulation');
    const ref = await writePresentation(ctx, crypto.randomUUID(), '2027-03-02');
    expect(ref.seq).toBe(BigInt(before.at(-1)!.seq) + 1n);
    expect(firstBrokenSeq(await readChain(db.pg))).toBeUndefined();
  });

  it(`REQ-M0-021 REQ-M0-022 : ${CONCURRENT_WRITES} écritures concurrentes = chaîne continue et valide`, async () => {
    const start = (await readChain(db.pg)).length;
    const ctxs = Array.from({ length: 8 }, () => context());
    let next = 0;
    const refs: { seq: bigint }[] = [];
    // Toutes les écritures sont lancées ensemble ; le pool limite les transactions simultanées.
    await Promise.all(
      Array.from({ length: POOL * 2 }, async () => {
        while (next < CONCURRENT_WRITES) {
          const i = next++;
          refs.push(
            await writePresentation(ctxs[i % ctxs.length]!, crypto.randomUUID(), '2027-04-01'),
          );
        }
      }),
    );
    const chain = await readChain(db.pg);
    expect(chain).toHaveLength(start + CONCURRENT_WRITES);
    expect(new Set(refs.map((r) => r.seq)).size).toBe(CONCURRENT_WRITES);
    expect(chain.map((r) => r.seq)).toEqual(chain.map((_, i) => String(i + 1)));
    expect(firstBrokenSeq(chain)).toBeUndefined();
  }, 600_000);

  it('REQ-M0-020 REQ-M0-022 : une altération directe en base (propriétaire du schéma) rompt la chaîne', async () => {
    const chain = await readChain(db.pg);
    const target = chain[Math.floor(chain.length / 2)]!;
    // L'application (biovigil_app) ne peut ni modifier ni supprimer.
    await db.pg.query('BEGIN');
    await db.pg.query('SET LOCAL ROLE biovigil_app');
    await expect(
      db.pg.query("UPDATE audit_events SET reason = 'x' WHERE seq = $1", [target.seq]),
    ).rejects.toThrow();
    await db.pg.query('ROLLBACK');
    // Le déclencheur refuse aussi le propriétaire, sauf désactivation explicite (test de qualification).
    await expect(
      db.pg.query("UPDATE audit_events SET reason = 'x' WHERE seq = $1", [target.seq]),
    ).rejects.toThrow(/BIOVIGIL_APPEND_ONLY/);
    await db.pg.query('BEGIN');
    await db.pg.query('ALTER TABLE audit_events DISABLE TRIGGER audit_events_append_only');
    await db.pg.query("UPDATE audit_events SET reason = 'altération synthétique' WHERE seq = $1", [
      target.seq,
    ]);
    const broken = firstBrokenSeq(await readChain(db.pg));
    await db.pg.query('ROLLBACK');
    expect(broken).toBe(target.seq);
    expect(firstBrokenSeq(await readChain(db.pg))).toBeUndefined();
  });
});
