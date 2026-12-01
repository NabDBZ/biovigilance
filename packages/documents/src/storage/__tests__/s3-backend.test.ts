import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  GetObjectCommand,
  GetObjectLockConfigurationCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { sha256Base64, sha256Hex } from '../bytes.js';
import { S3ObjectBackend } from '../s3-backend.js';
import { DAY_MS, TestClock, bytesOf, errorCodeOf } from './helpers.js';

const s3 = mockClient(S3Client);

function s3Error(name: string): Error {
  const e = new Error(name);
  e.name = name;
  return e;
}

describe('S3ObjectBackend — compatible S3 (doublure aws-sdk-client-mock)', () => {
  let clock: TestClock;
  let backend: S3ObjectBackend;

  beforeEach(() => {
    s3.reset();
    clock = new TestClock();
    backend = new S3ObjectBackend({
      client: new S3Client({
        region: 'ca-central-1',
        credentials: { accessKeyId: 'AKIDSYNTHETIC', secretAccessKey: 'synthetic-not-a-secret' },
      }),
      bucket: 'biovigil-test',
      now: clock.now,
    });
  });

  it('REQ-M0-022 : écrit avec verrou d’objet en mode conformité, SHA-256 et écriture conditionnelle', async () => {
    s3.on(PutObjectCommand).resolves({ VersionId: 'v-1' });
    const bytes = bytesOf('version signée');
    const retainUntil = new Date(clock.now().getTime() + 25 * 366 * DAY_MS).toISOString();
    const ref = await backend.putObject({
      key: 'files/2026/11/a',
      bytes,
      contentType: 'application/pdf',
      sha256: sha256Hex(bytes),
      retainUntil,
      mustNotExist: true,
    });
    expect(ref).toEqual({ key: 'files/2026/11/a', versionId: 'v-1' });
    const input = s3.commandCalls(PutObjectCommand)[0]!.args[0].input;
    expect(input.Bucket).toBe('biovigil-test');
    expect(input.ObjectLockMode).toBe('COMPLIANCE');
    expect(input.ObjectLockRetainUntilDate?.toISOString()).toBe(retainUntil);
    expect(input.ChecksumSHA256).toBe(sha256Base64(bytes));
    expect(input.IfNoneMatch).toBe('*');
    expect(input).not.toHaveProperty('BypassGovernanceRetention');
  });

  it('sans verrou demandé, n’envoie aucun en-tête de verrou', async () => {
    s3.on(PutObjectCommand).resolves({ VersionId: 'v-2' });
    const bytes = bytesOf('brouillon');
    await backend.putObject({
      key: 'k',
      bytes,
      contentType: 'text/plain',
      sha256: sha256Hex(bytes),
    });
    const input = s3.commandCalls(PutObjectCommand)[0]!.args[0].input;
    expect(input.ObjectLockMode).toBeUndefined();
    expect(input.IfNoneMatch).toBeUndefined();
  });

  it('refuse un compartiment non versionné (pas de VersionId)', async () => {
    s3.on(PutObjectCommand).resolves({});
    const bytes = bytesOf('x');
    await expect(
      backend.putObject({ key: 'k', bytes, contentType: 'text/plain', sha256: sha256Hex(bytes) }),
    ).rejects.toThrow(/VersioningNotEnabled/);
  });

  it('traduit les erreurs S3 : clé existante (CONFLICT), empreinte refusée (HASH_MISMATCH)', async () => {
    const bytes = bytesOf('x');
    const input = { key: 'k', bytes, contentType: 'text/plain', sha256: sha256Hex(bytes) };
    s3.on(PutObjectCommand).rejects(s3Error('PreconditionFailed'));
    expect(await errorCodeOf(backend.putObject(input))).toBe('CONFLICT');
    s3.on(PutObjectCommand).rejects(s3Error('BadDigest'));
    expect(await errorCodeOf(backend.putObject(input))).toBe('HASH_MISMATCH');
    expect(
      await errorCodeOf(backend.putObject({ ...input, sha256: sha256Hex(bytesOf('autre')) })),
    ).toBe('HASH_MISMATCH');
  });

  it('REQ-M0-022 : test WORM — suppression refusée avant retainUntil, sans appel DeleteObject', async () => {
    const retainUntil = new Date(clock.now().getTime() + 30 * DAY_MS);
    s3.on(HeadObjectCommand).resolves({
      VersionId: 'v-1',
      ContentLength: 3,
      ContentType: 'application/pdf',
      ObjectLockMode: 'COMPLIANCE',
      ObjectLockRetainUntilDate: retainUntil,
    });
    expect(await errorCodeOf(backend.deleteObject({ key: 'k', versionId: 'v-1' }))).toBe(
      'RETENTION_HOLD',
    );
    expect(s3.commandCalls(DeleteObjectCommand)).toHaveLength(0);

    clock.advance(31 * DAY_MS);
    s3.on(DeleteObjectCommand).resolves({});
    await backend.deleteObject({ key: 'k', versionId: 'v-1' });
    const del = s3.commandCalls(DeleteObjectCommand)[0]!.args[0].input;
    expect(del.VersionId).toBe('v-1');
    expect(del.BypassGovernanceRetention).toBeUndefined();
  });

  it('REQ-M0-022 : un refus du stockage (verrou) devient RETENTION_HOLD', async () => {
    s3.on(HeadObjectCommand).resolves({ VersionId: 'v-1', ContentLength: 1 });
    s3.on(DeleteObjectCommand).rejects(s3Error('AccessDenied'));
    expect(await errorCodeOf(backend.deleteObject({ key: 'k', versionId: 'v-1' }))).toBe(
      'RETENTION_HOLD',
    );
  });

  it('lit une version précise ; version inconnue = NOT_FOUND', async () => {
    // Corps minimal : le SDK expose `transformToByteArray` sur le flux de réponse.
    const body = { transformToByteArray: async () => new Uint8Array(Buffer.from('abc')) } as never;
    s3.on(GetObjectCommand, { Bucket: 'biovigil-test', Key: 'k', VersionId: 'v-1' }).resolves({
      Body: body,
    });
    s3.on(GetObjectCommand, { VersionId: 'v-x' }).rejects(s3Error('NoSuchVersion'));
    expect(new TextDecoder().decode(await backend.getObject({ key: 'k', versionId: 'v-1' }))).toBe(
      'abc',
    );
    expect(await errorCodeOf(backend.getObject({ key: 'k', versionId: 'v-x' }))).toBe('NOT_FOUND');
    s3.on(HeadObjectCommand).rejects(s3Error('NotFound'));
    expect(await errorCodeOf(backend.headObject({ key: 'k', versionId: 'v-x' }))).toBe('NOT_FOUND');
  });

  it('URL signée d’une version, durée transmise', async () => {
    const url = await backend.presignGet({ key: 'files/a', versionId: 'v-1' }, 60);
    const u = new URL(url);
    expect(u.searchParams.get('versionId')).toBe('v-1');
    expect(u.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(u.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('vérifie au démarrage le versionnement et le verrou d’objet du compartiment', async () => {
    s3.on(GetBucketVersioningCommand).resolves({ Status: 'Enabled' });
    s3.on(GetObjectLockConfigurationCommand).resolves({
      ObjectLockConfiguration: { ObjectLockEnabled: 'Enabled' },
    });
    await expect(backend.assertWormReady()).resolves.toBeUndefined();

    s3.on(GetObjectLockConfigurationCommand).resolves({});
    await expect(backend.assertWormReady()).rejects.toThrow(/ObjectLockNotEnabled/);
    s3.on(GetBucketVersioningCommand).resolves({ Status: 'Suspended' });
    await expect(backend.assertWormReady()).rejects.toThrow(/VersioningNotEnabled/);
  });
});
