import { mkdtemp, readFile, rm, stat, writeFile, chmod } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../bytes.js';
import { LocalFsObjectBackend } from '../local-backend.js';
import { DAY_MS, TestClock, bytesOf, errorCodeOf } from './helpers.js';

const SIGNING_KEY = 'cle-de-test-synthetique-non-secrete-0123456789';

describe('LocalFsObjectBackend — WORM simulé (développement)', () => {
  let root: string;
  let clock: TestClock;
  let backend: LocalFsObjectBackend;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-m018-'));
    clock = new TestClock();
    backend = new LocalFsObjectBackend({
      root,
      bucket: 'biovigil-test',
      signingKey: SIGNING_KEY,
      publicBaseUrl: 'http://localhost:3001/api/v1/m0/files/local',
      now: clock.now,
    });
    await backend.assertWormReady();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const put = (key: string, text: string, retainUntil?: string, mustNotExist = false) => {
    const bytes = bytesOf(text);
    return backend.putObject({
      key,
      bytes,
      contentType: 'text/plain',
      sha256: sha256Hex(bytes),
      ...(retainUntil ? { retainUntil } : {}),
      mustNotExist,
    });
  };

  it('écrit une version en lecture seule et la relit', async () => {
    const ref = await put('files/2026/11/a', 'contenu synthétique');
    expect(new TextDecoder().decode(await backend.getObject(ref))).toBe('contenu synthétique');
    const head = await backend.headObject(ref);
    expect(head.sizeBytes).toBe(bytesOf('contenu synthétique').byteLength);
    const file = path.join(root, 'biovigil-test', 'files/2026/11/a', `${ref.versionId}.bin`);
    expect((await stat(file)).mode & 0o777).toBe(0o444);
  });

  it('refuse des octets dont l’empreinte annoncée est fausse (HASH_MISMATCH)', async () => {
    expect(
      await errorCodeOf(
        backend.putObject({
          key: 'files/x',
          bytes: bytesOf('a'),
          contentType: 'text/plain',
          sha256: sha256Hex(bytesOf('b')),
        }),
      ),
    ).toBe('HASH_MISMATCH');
  });

  it('REQ-M0-022 : test WORM — suppression refusée avant retainUntil, permise après', async () => {
    const retainUntil = new Date(clock.now().getTime() + 30 * DAY_MS).toISOString();
    const ref = await put('files/2026/11/signe', 'version signée', retainUntil);
    const head = await backend.headObject(ref);
    expect(head.lockMode).toBe('COMPLIANCE');
    expect(head.retainUntil).toBe(retainUntil);

    expect(await errorCodeOf(backend.deleteObject(ref))).toBe('RETENTION_HOLD');
    expect(new TextDecoder().decode(await backend.getObject(ref))).toBe('version signée');

    clock.advance(31 * DAY_MS);
    await backend.deleteObject(ref);
    expect(await errorCodeOf(backend.getObject(ref))).toBe('NOT_FOUND');
  });

  it('REQ-M0-022 : écrasement refusé avant retainUntil ; nouvelle version permise après', async () => {
    const retainUntil = new Date(clock.now().getTime() + 10 * DAY_MS).toISOString();
    const first = await put('files/k', 'v1', retainUntil);
    expect(await errorCodeOf(put('files/k', 'v2'))).toBe('RETENTION_HOLD');
    clock.advance(11 * DAY_MS);
    const second = await put('files/k', 'v2');
    expect(second.versionId).not.toBe(first.versionId);
    // La version d'origine est intacte (versionnement).
    expect(new TextDecoder().decode(await backend.getObject(first))).toBe('v1');
    expect(new TextDecoder().decode(await backend.getObject(second))).toBe('v2');
  });

  it('écriture conditionnelle : une clé existante est refusée (CONFLICT)', async () => {
    await put('files/unique', 'a', undefined, true);
    expect(await errorCodeOf(put('files/unique', 'b', undefined, true))).toBe('CONFLICT');
  });

  it('refuse une clé qui sort du compartiment (traversée de chemin)', async () => {
    for (const key of ['../evasion', 'files/../../x', '/absolu', 'a//b']) {
      expect(await errorCodeOf(put(key, 'x'))).toBe('VALIDATION');
    }
    expect(await errorCodeOf(backend.getObject({ key: 'files/a', versionId: '../../etc' }))).toBe(
      'NOT_FOUND',
    );
  });

  it('une altération directe du fichier est visible à la relecture (contrôle par l’appelant)', async () => {
    const ref = await put('files/alteration', 'original');
    const file = path.join(root, 'biovigil-test', 'files/alteration', `${ref.versionId}.bin`);
    await chmod(file, 0o644);
    await writeFile(file, 'altéré');
    expect(sha256Hex(await backend.getObject(ref))).not.toBe(sha256Hex(bytesOf('original')));
    expect((await readFile(file, 'utf8')).length).toBeGreaterThan(0);
  });

  it('URL signée : vérifiée, refusée si altérée ou expirée', async () => {
    const ref = await put('files/url', 'x');
    const url = await backend.presignGet(ref, 60);
    expect(backend.verifySignedUrl(url)).toEqual(ref);

    const tampered = url.replace(
      /sig=([0-9a-f])/,
      (_m, c: string) => `sig=${c === '0' ? '1' : '0'}`,
    );
    expect(await errorCodeOf(Promise.resolve().then(() => backend.verifySignedUrl(tampered)))).toBe(
      'FORBIDDEN',
    );
    const otherKey = url.replace('files%2Furl', 'files%2Fautre');
    expect(await errorCodeOf(Promise.resolve().then(() => backend.verifySignedUrl(otherKey)))).toBe(
      'FORBIDDEN',
    );
    clock.advance(61_000);
    expect(await errorCodeOf(Promise.resolve().then(() => backend.verifySignedUrl(url)))).toBe(
      'FORBIDDEN',
    );
  });

  it('refuse une clé de signature trop courte', () => {
    expect(
      () =>
        new LocalFsObjectBackend({
          root,
          bucket: 'b',
          signingKey: 'court',
          publicBaseUrl: 'http://localhost',
        }),
    ).toThrow();
  });
});
