/**
 * Tests contre PostgreSQL : clés de données dans `encryption_keys`, PII chiffrées au repos,
 * effacement cryptographique et rotation de KEK (REQ-M0-010, REQ-M0-060, REQ-M0-061).
 */
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import { BlindIndexer } from '../src/blind-index.js';
import { SqlDataKeyStore } from '../src/data-key-store.js';
import { EnvelopeEncryption } from '../src/envelope.js';
import { EnvelopePiiJsonSealer } from '../src/pii-json.js';
import { prismaTransactionRunner } from '../src/transactions.js';
import { createScratchDb, hasDatabase, type ScratchDb } from './db.js';
import { CANARY, localKeys, scope } from './helpers.js';

describe.skipIf(!hasDatabase)('PII au repos (PostgreSQL)', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;

  beforeAll(async () => {
    db = await createScratchDb('pii');
    prisma = new PrismaClient({ datasourceUrl: db.url });
    await db.pg.query(`CREATE TABLE synthetic_pii_records (
      id uuid PRIMARY KEY, full_name bytea, full_name_bidx text, snapshot jsonb)`);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('REQ-M0-010 REQ-M0-060 : la valeur "CANARI-PII-0001" n’apparaît nulle part en clair en base', async () => {
    const keys = localKeys();
    const enc = new EnvelopeEncryption({ keys, store: new SqlDataKeyStore(prisma) });
    const sealer = new EnvelopePiiJsonSealer(enc);
    const bidx = new BlindIndexer(new Uint8Array(randomBytes(32)));
    const s = scope();
    await prismaTransactionRunner(prisma).run(
      { actor: {} as never, locale: 'fr', correlationId: 'c' },
      async (ctx) => {
        const tx = ctx.tx as unknown as PrismaClient;
        const cipher = await enc.encrypt(s, CANARY, tx);
        const snapshot = await sealer.seal(s, { patient: { name: CANARY } }, ['patient.name'], tx);
        await tx.$executeRawUnsafe(
          'INSERT INTO synthetic_pii_records VALUES ($1::uuid, $2, $3, $4::jsonb)',
          s.id,
          Buffer.from(cipher),
          bidx.compute(CANARY, 'synthetic.full_name'),
          JSON.stringify(snapshot),
        );
      },
    );
    // Parcours de toutes les tables du schéma : ni texte clair, ni hexadécimal, ni base64.
    const { rows: tables } = await db.pg.query<{ t: string }>(
      `SELECT quote_ident(tablename) AS t FROM pg_tables WHERE schemaname = current_schema()`,
    );
    const needles = [
      CANARY,
      CANARY.toLowerCase(),
      Buffer.from(CANARY).toString('hex'),
      Buffer.from(CANARY).toString('base64'),
      Buffer.from(JSON.stringify(CANARY)).toString('base64'),
    ];
    let scanned = 0;
    for (const { t } of tables) {
      const { rows } = await db.pg.query<{ j: string }>(
        `SELECT to_jsonb(x)::text AS j FROM ${t} x`,
      );
      for (const r of rows) {
        scanned++;
        for (const n of needles) expect(r.j.toLowerCase()).not.toContain(n.toLowerCase());
      }
    }
    expect(scanned).toBeGreaterThan(1);
    const { rows } = await db.pg.query(
      'SELECT octet_length(wrapped_key) AS n, kek_id FROM encryption_keys WHERE scope_id = $1',
      [s.id],
    );
    expect(rows).toEqual([{ n: 60, kek_id: keys.currentKekId() }]);
    const stored = await db.pg.query<{ full_name: Buffer }>(
      'SELECT full_name FROM synthetic_pii_records WHERE id = $1',
      [s.id],
    );
    expect(await enc.decryptText(s, new Uint8Array(stored.rows[0]!.full_name))).toBe(CANARY);
  });

  it('une seule clé par enregistrement, même sous concurrence', async () => {
    const enc = new EnvelopeEncryption({ keys: localKeys(), store: new SqlDataKeyStore(prisma) });
    const s = scope();
    const ciphers = await Promise.all(Array.from({ length: 12 }, () => enc.encrypt(s, CANARY)));
    const kids = new Set(ciphers.map((c) => enc.keyIdOf(c)));
    expect(kids.size).toBe(1);
    for (const c of ciphers) expect(await enc.decryptText(s, c)).toBe(CANARY);
    const { rows } = await db.pg.query(
      'SELECT count(*)::int AS n FROM encryption_keys WHERE scope_id = $1',
      [s.id],
    );
    expect(rows[0]).toEqual({ n: 1 });
  });

  it('REQ-M0-061 : effacement cryptographique en base, puis rotation de KEK', async () => {
    const keys = localKeys(['kek-db-1']);
    const store = new SqlDataKeyStore(prisma);
    const enc = new EnvelopeEncryption({ keys, store });
    const kept = scope();
    const gone = scope();
    const cKept = await enc.encrypt(kept, CANARY);
    const cGone = await enc.encrypt(gone, CANARY);
    const disposalId = '0190b000-0000-7000-8000-0000000000dd' as UUID;
    expect(await enc.shred(gone, disposalId)).toBe(true);
    const { rows } = await db.pg.query(
      `SELECT octet_length(wrapped_key) AS n, destroyed_at IS NOT NULL AS destroyed,
              destroyed_by_disposal_id::text AS d FROM encryption_keys WHERE scope_id = $1`,
      [gone.id],
    );
    expect(rows).toEqual([{ n: 0, destroyed: true, d: disposalId }]);
    await expect(enc.decrypt(gone, cGone)).rejects.toThrow('INVALID_STATE');

    keys.addKek('kek-db-2', new Uint8Array(randomBytes(32)));
    keys.setCurrent('kek-db-2');
    const res = await enc.rotateKek(['kek-db-1'], { batchSize: 1 });
    expect(res.rewrapped).toBe(1);
    keys.removeKek('kek-db-1');
    expect(await enc.decryptText(kept, cKept)).toBe(CANARY);
    const after = await store.findByScope(gone);
    expect(after?.kekId).toBe('kek-db-1'); // clé détruite : jamais réenveloppée
    expect(await store.findById(after!.id)).toMatchObject({ destroyedByDisposalId: disposalId });
  });
});
