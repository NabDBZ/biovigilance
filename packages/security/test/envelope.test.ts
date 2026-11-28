import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { aesGcmDecrypt, aesGcmEncrypt, DecryptionError } from '../src/aead.js';
import { InMemoryDataKeyStore } from '../src/data-key-store.js';
import { EnvelopeEncryption } from '../src/envelope.js';
import { localSecurityFromEnv, LocalKeyProvider } from '../src/key-provider.js';
import { CANARY, localKeys, scope } from './helpers.js';

const disposal = '0190b000-0000-7000-8000-00000000005d' as UUID;

function setup(ids?: string[]) {
  const keys = localKeys(ids);
  const store = new InMemoryDataKeyStore();
  return { keys, store, enc: new EnvelopeEncryption({ keys, store }) };
}

describe('AES-256-GCM', () => {
  it('chiffre avec un IV aléatoire et refuse une altération ou un autre contexte', () => {
    const key = new Uint8Array(randomBytes(32));
    const aad = Buffer.from('ctx');
    const a = aesGcmEncrypt(key, Buffer.from(CANARY), aad);
    const b = aesGcmEncrypt(key, Buffer.from(CANARY), aad);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(Buffer.from(aesGcmDecrypt(key, a, aad)).toString()).toBe(CANARY);
    const tampered = new Uint8Array(a);
    tampered[15] = (tampered[15]! ^ 1) & 0xff;
    expect(() => aesGcmDecrypt(key, tampered, aad)).toThrow(DecryptionError);
    expect(() => aesGcmDecrypt(key, a, Buffer.from('autre'))).toThrow(DecryptionError);
    expect(() => aesGcmEncrypt(new Uint8Array(16), a, aad)).toThrow(RangeError);
  });
});

describe('Chiffrement en enveloppe', () => {
  it('REQ-M0-010 REQ-M0-060 : une clé de données par enregistrement, aucun texte clair', async () => {
    const { enc, store } = setup();
    const s1 = scope();
    const s2 = scope();
    const c1 = await enc.encrypt(s1, CANARY);
    const c2 = await enc.encrypt(s2, CANARY);
    expect(Buffer.from(c1).toString('latin1')).not.toContain(CANARY);
    expect(enc.keyIdOf(c1)).not.toBe(enc.keyIdOf(c2));
    expect(await enc.keyId(s1)).toBe(enc.keyIdOf(c1));
    expect(await enc.decryptText(s1, c1)).toBe(CANARY);
    // La DEK est stockée enveloppée (jamais 32 octets bruts).
    const rec = await store.findByScope(s1);
    expect(rec?.wrappedKey.length).toBe(12 + 32 + 16);
    // Un texte chiffré déplacé vers une autre portée ne se déchiffre pas.
    await expect(enc.decrypt(s2, c1)).rejects.toSatisfy(
      (e) => isBiovigilError(e) && e.code === 'VALIDATION',
    );
    // Altération détectée.
    const bad = new Uint8Array(c1);
    bad[bad.length - 1] = (bad[bad.length - 1]! ^ 0xff) & 0xff;
    await expect(enc.decrypt(s1, bad)).rejects.toSatisfy(
      (e) => isBiovigilError(e) && e.code === 'VALIDATION',
    );
    await expect(enc.decrypt(s1, new Uint8Array([9, 9]))).rejects.toThrow();
    // Pas de clé créée au déchiffrement.
    await expect(enc.decrypt(scope(), c1)).rejects.toSatisfy(
      (e) => isBiovigilError(e) && e.code === 'INVALID_STATE',
    );
  });

  it('REQ-M0-061 : effacement cryptographique irréversible', async () => {
    const { enc } = setup();
    const s = scope();
    const c = await enc.encrypt(s, CANARY);
    expect(await enc.isShredded(s)).toBe(false);
    expect(await enc.shred(s, disposal)).toBe(true);
    expect(await enc.shred(s, disposal)).toBe(false);
    expect(await enc.isShredded(s)).toBe(true);
    const err = await enc.decrypt(s, c).catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.code).toBe('INVALID_STATE');
    expect(JSON.stringify(err)).not.toContain(CANARY);
    // Aucune nouvelle PII ne peut être chiffrée pour une portée détruite.
    await expect(enc.encrypt(s, 'autre valeur')).rejects.toThrow();
  });

  it('REQ-M0-010 : rotation de la KEK sans rechiffrer les données', async () => {
    const { enc, keys, store } = setup(['kek-1']);
    const scopes = Array.from({ length: 5 }, () => scope());
    const ciphers = await Promise.all(scopes.map((s) => enc.encrypt(s, CANARY)));
    const shredded = scopes[4]!;
    await enc.shred(shredded, disposal);
    keys.addKek('kek-2', new Uint8Array(randomBytes(32)));
    keys.setCurrent('kek-2');
    const res = await enc.rotateKek(['kek-1'], { batchSize: 2 });
    expect(res).toEqual({ toKekId: 'kek-2', rewrapped: 4 });
    keys.removeKek('kek-1');
    for (let i = 0; i < 4; i++) {
      expect(await enc.decryptText(scopes[i]!, ciphers[i]!)).toBe(CANARY);
      expect((await store.findByScope(scopes[i]!))?.kekId).toBe('kek-2');
    }
    expect(() => keys.removeKek('kek-2')).toThrow(RangeError);
    // Idempotent.
    expect((await enc.rotateKek(['kek-1', 'kek-2'])).rewrapped).toBe(0);
  });

  it('fournisseur local : validation des KEK', () => {
    expect(() => new LocalKeyProvider({ a: new Uint8Array(32) }, 'b')).toThrow(RangeError);
    expect(() => new LocalKeyProvider({ 'bad id!': new Uint8Array(32) }, 'bad id!')).toThrow();
    expect(() => new LocalKeyProvider({ a: new Uint8Array(16) }, 'a')).toThrow(RangeError);
  });

  it('configuration locale par environnement, interdite en production, sans révéler les valeurs', () => {
    const secret = randomBytes(32).toString('base64');
    const env = {
      NODE_ENV: 'test',
      PII_LOCAL_KEKS: `kek-a:${secret},kek-b:${randomBytes(32).toString('base64')}`,
      PII_LOCAL_KEK_CURRENT: 'kek-b',
      PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
    };
    const cfg = localSecurityFromEnv(env);
    expect(cfg.keyProvider.currentKekId()).toBe('kek-b');
    expect(cfg.blindIndexKey.length).toBe(32);
    const errors = [
      () => localSecurityFromEnv({ ...env, NODE_ENV: 'production' }),
      () => localSecurityFromEnv({ ...env, PII_LOCAL_KEKS: `kek-a:${secret.slice(0, 10)}` }),
      () => localSecurityFromEnv({ ...env, PII_LOCAL_KEK_CURRENT: 'kek-z' }),
      () => localSecurityFromEnv({ ...env, PII_BLIND_INDEX_KEY: 'c2hvcnQ=' }),
      () => localSecurityFromEnv({}),
    ];
    for (const f of errors) {
      let message = '';
      try {
        f();
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toMatch(/Configuration invalide/);
      expect(message).not.toContain(secret.slice(0, 10));
    }
  });
});
