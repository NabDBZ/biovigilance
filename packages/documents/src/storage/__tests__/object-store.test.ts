import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  SIGNED_URL_MAX_TTL_SECONDS,
  type EntityRef,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { sha256Hex } from '../bytes.js';
import type { ObjectEncryption } from '../encryption.js';
import { LocalFsObjectBackend } from '../local-backend.js';
import { PrismaObjectStore } from '../object-store.js';
import {
  DAY_MS,
  SpyAudit,
  TestClock,
  bytesOf,
  createMigratedDb,
  errorCodeOf,
  hasDatabase,
  readStream,
  userContext,
  type ScratchDb,
} from './helpers.js';

/** Chiffrement factice AES-256-GCM (tests seulement ; l'implémentation relève de M0-16). */
class FakeEncryption implements ObjectEncryption {
  private readonly keys = new Map<string, Buffer | null>();
  async encrypt(_scope: EntityRef, plaintext: Uint8Array) {
    const id = '0190b000-0000-7000-8000-0000000000e1' as UUID;
    const key = this.keys.get(id) ?? randomBytes(32);
    this.keys.set(id, key);
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([c.update(plaintext), c.final()]);
    return {
      ciphertext: new Uint8Array(Buffer.concat([iv, c.getAuthTag(), body])),
      encryptionKeyId: id,
    };
  }
  async decrypt(id: UUID, ciphertext: Uint8Array) {
    const key = this.keys.get(id);
    if (!key) throw Object.assign(new Error('INVALID_STATE'), { code: 'INVALID_STATE' });
    const buf = Buffer.from(ciphertext);
    const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return new Uint8Array(Buffer.concat([d.update(buf.subarray(28)), d.final()]));
  }
  shred(id: UUID) {
    this.keys.set(id, null);
    this.keys.delete(id);
  }
}

describe.skipIf(!hasDatabase)(
  'PrismaObjectStore — file_objects + stockage local (PostgreSQL)',
  () => {
    let db: ScratchDb;
    let prisma: PrismaClient;
    let root: string;
    let clock: TestClock;
    let audit: SpyAudit;
    let backend: LocalFsObjectBackend;
    let store: PrismaObjectStore;
    let encryption: FakeEncryption;

    beforeAll(async () => {
      db = await createMigratedDb('store');
      prisma = new PrismaClient({ datasourceUrl: db.url });
    });

    afterAll(async () => {
      await prisma?.$disconnect();
      await db?.drop();
    });

    beforeEach(async () => {
      if (root) await rm(root, { recursive: true, force: true });
      root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-m018-store-'));
      clock = new TestClock();
      audit = new SpyAudit();
      encryption = new FakeEncryption();
      backend = new LocalFsObjectBackend({
        root,
        bucket: 'biovigil-test',
        signingKey: 'cle-de-test-synthetique-non-secrete-0123456789',
        publicBaseUrl: 'http://localhost:3001/api/v1/m0/files/local',
        now: clock.now,
      });
      store = new PrismaObjectStore({
        prisma,
        backend,
        audit,
        encryption,
        now: clock.now,
        maxBytes: 1024,
      });
      await store.init();
    });

    const ctx = userContext(['core.document.read']);

    it('REQ-M0-040 : enregistre FileObject avec SHA-256, version et taille ; vérifie à la lecture', async () => {
      const bytes = bytesOf('contenu synthétique');
      const stored = await store.put(ctx, {
        bytes,
        mime: 'text/plain',
        filename: 'synthetique.txt',
      });
      expect(stored.sha256).toBe(sha256Hex(bytes));

      const row = await prisma.fileObject.findUniqueOrThrow({ where: { id: stored.fileId } });
      expect(row.bucket).toBe('biovigil-test');
      expect(row.objectKey).toBe(`files/2026/11/${stored.fileId}`);
      expect(row.objectVersionId).toMatch(/^[0-9a-f-]{36}$/);
      expect(row.sha256).toBe(stored.sha256);
      expect(row.sizeBytes).toBe(BigInt(bytes.byteLength));
      expect(row.uploadedBy).toBe(ctx.actor.id);
      expect(row.wormRetainUntil).toBeNull();

      const got = await store.get(ctx, stored.fileId);
      expect(got.mime).toBe('text/plain');
      expect(sha256Hex(await readStream(got.stream))).toBe(stored.sha256);
    });

    it('accepte un flux et refuse un objet trop volumineux', async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytesOf('ab'));
          c.enqueue(bytesOf('cd'));
          c.close();
        },
      });
      const stored = await store.put(ctx, { bytes: stream, mime: 'text/plain', filename: 'f.txt' });
      expect(stored.sha256).toBe(sha256Hex(bytesOf('abcd')));
      expect(
        await errorCodeOf(
          store.put(ctx, { bytes: new Uint8Array(2048), mime: 'text/plain', filename: 'gros.bin' }),
        ),
      ).toBe('VALIDATION');
    });

    it('REQ-M0-040 : une altération du contenu stocké est détectée à la lecture (HASH_MISMATCH)', async () => {
      const stored = await store.put(ctx, {
        bytes: bytesOf('original'),
        mime: 'text/plain',
        filename: 'o.txt',
      });
      const row = await prisma.fileObject.findUniqueOrThrow({ where: { id: stored.fileId } });
      const file = path.join(root, 'biovigil-test', row.objectKey, `${row.objectVersionId}.bin`);
      await chmod(file, 0o644);
      await writeFile(file, 'altéré');
      expect(await errorCodeOf(store.get(ctx, stored.fileId))).toBe('HASH_MISMATCH');
    });

    it('REQ-M0-022 : test WORM — destruction refusée avant retainUntil, permise après (fiche résiduelle)', async () => {
      const retainUntil = new Date(clock.now().getTime() + 25 * 366 * DAY_MS).toISOString();
      const stored = await store.put(ctx, {
        bytes: bytesOf('version signée'),
        mime: 'application/pdf',
        filename: 'signe.pdf',
        worm: { retainUntil },
      });
      const row = await prisma.fileObject.findUniqueOrThrow({ where: { id: stored.fileId } });
      expect(row.wormRetainUntil?.toISOString()).toBe(retainUntil);
      const head = await backend.headObject({
        key: row.objectKey,
        versionId: row.objectVersionId!,
      });
      expect(head.lockMode).toBe('COMPLIANCE');

      const purge = () =>
        prisma.$transaction((tx) =>
          store.purge(
            { ...ctx, tx: tx as unknown as TxClient },
            stored.fileId,
            'Destruction approuvée',
          ),
        );
      expect(await errorCodeOf(purge())).toBe('RETENTION_HOLD');
      // Même en contournant le service, le stockage refuse.
      expect(
        await errorCodeOf(
          backend.deleteObject({ key: row.objectKey, versionId: row.objectVersionId! }),
        ),
      ).toBe('RETENTION_HOLD');
      expect((await store.get(ctx, stored.fileId)).sha256).toBe(stored.sha256);

      clock.advance(25 * 366 * DAY_MS + DAY_MS);
      await purge();
      const after = await prisma.fileObject.findUniqueOrThrow({ where: { id: stored.fileId } });
      expect(after.purgedAt).not.toBeNull();
      expect(after.sha256).toBe(stored.sha256);
      expect(await errorCodeOf(store.get(ctx, stored.fileId))).toBe('NOT_FOUND');
      expect(audit.records.at(-1)?.input).toMatchObject({
        action: 'dispose',
        reason: 'Destruction approuvée',
      });
    });

    it('refuse un verrou WORM dans le passé ou mal formé', async () => {
      const base = { bytes: bytesOf('x'), mime: 'text/plain', filename: 'x.txt' };
      expect(
        await errorCodeOf(
          store.put(ctx, { ...base, worm: { retainUntil: '2020-01-01T00:00:00.000Z' } }),
        ),
      ).toBe('VALIDATION');
      expect(await errorCodeOf(store.put(ctx, { ...base, worm: { retainUntil: 'demain' } }))).toBe(
        'VALIDATION',
      );
      expect(await errorCodeOf(store.put(ctx, { ...base, mime: 'pas un mime' }))).toBe(
        'VALIDATION',
      );
    });

    it(`URL signée : durée ≤ ${SIGNED_URL_MAX_TTL_SECONDS} s, émission auditée (export) dans une transaction`, async () => {
      const stored = await store.put(ctx, {
        bytes: bytesOf('x'),
        mime: 'text/plain',
        filename: 'x.txt',
      });
      expect(
        await errorCodeOf(
          store.signedDownloadUrl(ctx, stored.fileId, SIGNED_URL_MAX_TTL_SECONDS + 1),
        ),
      ).toBe('VALIDATION');
      expect(await errorCodeOf(store.signedDownloadUrl(ctx, stored.fileId, 0))).toBe('VALIDATION');
      expect(audit.records).toHaveLength(0);

      const { url, expiresAt } = await store.signedDownload(ctx, stored.fileId, 60);
      expect(expiresAt).toBe(new Date(clock.now().getTime() + 60_000).toISOString());
      expect(backend.verifySignedUrl(url).key).toBe(`files/2026/11/${stored.fileId}`);
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0]!.input).toMatchObject({
        action: 'export',
        entity: { module: 'm0', type: 'stored_file', id: stored.fileId },
        metadata: { channel: 'signed_url', ttlSeconds: 60 },
      });
      expect(
        await errorCodeOf(
          store.signedDownloadUrl(ctx, '0190b000-0000-7000-8000-00000000dead' as UUID),
        ),
      ).toBe('NOT_FOUND');
    });

    it('écrit FileObject dans la transaction de l’appelant (annulée = aucune ligne)', async () => {
      let fileId: UUID | undefined;
      await expect(
        prisma.$transaction(async (tx) => {
          const r = await store.put(
            { ...ctx, tx: tx as unknown as TxClient },
            { bytes: bytesOf('annulé'), mime: 'text/plain', filename: 'a.txt' },
          );
          fileId = r.fileId;
          throw new Error('annulation synthétique');
        }),
      ).rejects.toThrow('annulation synthétique');
      expect(fileId).toBeDefined();
      expect(await prisma.fileObject.findUnique({ where: { id: fileId! } })).toBeNull();
    });

    it('pièce jointe d’un fichier téléversé : ligne `attachments` dans la transaction, auditée ; fichier inconnu refusé', async () => {
      const stored = await store.put(ctx, {
        bytes: bytesOf('capture synthétique'),
        mime: 'image/png',
        filename: 'capture.png',
      });
      const owner = {
        module: 'm4',
        type: 'shortage',
        id: '0190b000-0000-7000-8000-0000000000a1',
      } as EntityRef;
      const attached = await prisma.$transaction(async (tx) =>
        store.attach({ ...ctx, tx: tx as unknown as TxClient }, { owner, fileId: stored.fileId }),
      );
      expect(attached).toMatchObject({ fileId: stored.fileId, mime: 'image/png' });
      const row = await prisma.attachment.findUniqueOrThrow({
        where: { id: attached.attachmentId },
      });
      expect(row).toMatchObject({
        ownerModule: 'm4',
        ownerType: 'shortage',
        ownerId: owner.id,
        fileId: stored.fileId,
        hash: stored.sha256,
        piiFlag: false,
      });
      expect(
        audit.records
          .filter((r) => r.input.entity.type === 'attachment')
          .map((r) => r.input.action),
      ).toEqual(['create']);
      expect(
        await errorCodeOf(
          prisma.$transaction(async (tx) =>
            store.attach(
              { ...ctx, tx: tx as unknown as TxClient },
              { owner, fileId: '0190b000-0000-7000-8000-0000000000ff' as UUID },
            ),
          ),
        ),
      ).toBe('NOT_FOUND');
    });

    it('REQ-M0-061 : chiffre par la clé de l’entité ; pas d’URL directe ; illisible après destruction de la clé', async () => {
      const scope = {
        module: 'm1',
        type: 'icsr_case',
        id: '0190b000-0000-7000-8000-0000000000c1',
      } as EntityRef;
      const plain = bytesOf('pièce jointe synthétique');
      const stored = await store.put(ctx, {
        bytes: plain,
        mime: 'application/pdf',
        filename: 'pj.pdf',
        encryptionScope: scope,
      });
      const row = await prisma.fileObject.findUniqueOrThrow({ where: { id: stored.fileId } });
      expect(row.encryptionKeyId).toBe('0190b000-0000-7000-8000-0000000000e1');
      const raw = await backend.getObject({ key: row.objectKey, versionId: row.objectVersionId! });
      expect(Buffer.from(raw).includes(Buffer.from(plain))).toBe(false);
      expect(sha256Hex(await readStream((await store.get(ctx, stored.fileId)).stream))).toBe(
        stored.sha256,
      );
      expect(await errorCodeOf(store.signedDownloadUrl(ctx, stored.fileId))).toBe('INVALID_STATE');
      encryption.shred(row.encryptionKeyId as UUID);
      expect(await errorCodeOf(store.get(ctx, stored.fileId))).toBe('INVALID_STATE');
    });

    it('sans service de chiffrement, refuse une portée de chiffrement (valeur prudente)', async () => {
      const plainStore = new PrismaObjectStore({ prisma, backend, audit, now: clock.now });
      expect(
        await errorCodeOf(
          plainStore.put(ctx, {
            bytes: bytesOf('x'),
            mime: 'text/plain',
            filename: 'x.txt',
            encryptionScope: { module: 'm1', type: 'icsr_case', id: ctx.actor.id },
          }),
        ),
      ).toBe('INVALID_STATE');
    });
  },
);
