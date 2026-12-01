/**
 * Contrat de `ObjectStore` (M0 §7.1.12 ; REQ-M0-022, REQ-M0-040) : empreinte SHA-256, verrou WORM
 * jusqu'à `retainUntil`, URL signée ≤ 300 s et auditée.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { SIGNED_URL_MAX_TTL_SECONDS, type UUID } from '@biovigil/contracts';
import {
  expectBiovigilError,
  expectRejection,
  syntheticUuid,
  type PlatformContractFixture,
  type PlatformFixtureFactory,
} from './fixture.js';

async function readStream(stream: ReadableStream): Promise<Uint8Array> {
  const reader = (stream as ReadableStream<Uint8Array>).getReader();
  const parts: number[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(...value);
  }
  return new Uint8Array(parts);
}

const bytesOf = (s: string) => new TextEncoder().encode(s);
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Suite de contrat du stockage objet. */
export function describeObjectStoreContract(name: string, setup: PlatformFixtureFactory): void {
  describe(`${name} — ObjectStore (contrat)`, () => {
    let f: PlatformContractFixture;
    beforeEach(async () => {
      f = await setup();
    });

    it('REQ-M0-040 : conserve les octets et leur empreinte SHA-256', async () => {
      const ctx = f.context(['pv_head']);
      const bytes = bytesOf('contenu synthétique');
      const stored = await f.storage.put(ctx, {
        bytes,
        mime: 'text/plain',
        filename: 'synthetique.txt',
      });
      expect(stored.sha256).toBe(sha(bytes));
      const got = await f.storage.get(ctx, stored.fileId);
      expect(got.sha256).toBe(stored.sha256);
      expect(got.mime).toBe('text/plain');
      expect(sha(await readStream(got.stream))).toBe(stored.sha256);
    });

    it('accepte un flux en entrée', async () => {
      const ctx = f.context(['pv_head']);
      const bytes = bytesOf('flux synthétique');
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes.slice(0, 4));
          c.enqueue(bytes.slice(4));
          c.close();
        },
      });
      const stored = await f.storage.put(ctx, {
        bytes: stream,
        mime: 'text/plain',
        filename: 'flux.txt',
      });
      expect(stored.sha256).toBe(sha(bytes));
    });

    it('signale un objet inconnu (NOT_FOUND)', async () => {
      await expectBiovigilError(
        f.storage.get(f.context(['pv_head']), syntheticUuid(0xdead) as UUID),
        'NOT_FOUND',
      );
    });

    it('REQ-M0-022 : refuse un écrasement avant `retainUntil` (WORM), puis le permet après', async () => {
      const ctx = f.context(['pv_head']);
      const day = 86_400_000;
      const locked = await f.storage.put(ctx, {
        bytes: bytesOf('version signée'),
        mime: 'application/pdf',
        filename: 'signe.pdf',
        worm: { retainUntil: new Date(f.now().getTime() + 25 * 366 * day).toISOString() },
      });
      await expectBiovigilError(
        f.overwriteObject(ctx, locked.fileId, bytesOf('altération')),
        'RETENTION_HOLD',
      );
      expect((await f.storage.get(ctx, locked.fileId)).sha256).toBe(locked.sha256);

      const shortLock = await f.storage.put(ctx, {
        bytes: bytesOf('verrou court'),
        mime: 'text/plain',
        filename: 'court.txt',
        worm: { retainUntil: new Date(f.now().getTime() + 400 * day).toISOString() },
      });
      f.advanceClock(800 * day);
      await expect(
        f.overwriteObject(ctx, shortLock.fileId, bytesOf('remplacement')),
      ).resolves.toBeDefined();
    });

    it(`limite la durée d'une URL signée à ${SIGNED_URL_MAX_TTL_SECONDS} s et audite son émission`, async () => {
      const ctx = f.context(['pv_head']);
      const stored = await f.storage.put(ctx, {
        bytes: bytesOf('x'),
        mime: 'text/plain',
        filename: 'x.txt',
      });
      await expectRejection(
        f.storage.signedDownloadUrl(ctx, stored.fileId, SIGNED_URL_MAX_TTL_SECONDS + 1),
      );
      const url = await f.storage.signedDownloadUrl(ctx, stored.fileId, 60);
      expect(typeof url).toBe('string');
      const page = await f.audit.query(f.context(['qa']), { actions: ['export'] }, { limit: 200 });
      expect(page.items.some((i) => i.entity.id === stored.fileId)).toBe(true);
    });
  });
}
