/**
 * Tests unitaires : règles de signature, stockages des réauthentifications (mémoire, Redis),
 * vérification d'un jeton mal formé, énoncés. Données synthétiques.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { SIGNATURE_MEANINGS, type UUID } from '@biovigil/contracts';
import {
  ESIGN_DECLARATION,
  InMemoryReauthPendingStore,
  InMemoryReauthStampStore,
  OidcCodeExchanger,
  RedisReauthPendingStore,
  RedisReauthStampStore,
  SIGNATURE_STATEMENTS,
  SigningRuleRegistry,
  claimedNonce,
  sameDigest,
  sha256Hex,
  verifyFreshIdentity,
  type PendingReauth,
} from '../src/index.js';

const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;

const pending = (state: string, expiresAt: number): PendingReauth => ({
  state,
  nonce: 'nonce-synthetique',
  codeVerifier: 'verificateur-synthetique',
  redirectUri: 'https://web.example.test/retour',
  userId: '019acb00-0000-7000-8000-000000000001' as UUID,
  purpose: 'signature',
  expiresAt,
});

describe('règles de signature', () => {
  it('règles de M0 par défaut ; refus par défaut des autres significations', () => {
    const r = new SigningRuleRegistry();
    expect(r.documentRule('approved')?.permission).toBe('core.document.approve');
    expect(r.documentRule('reviewed')?.permission).toBe('core.document.review');
    expect(r.documentRule('submitted')).toBeUndefined();
    expect(r.snapshotRule('m1', 'icsr_case', 'approved')).toBeUndefined();
  });

  it('validation : permission, désignation, états, doublon', () => {
    const r = new SigningRuleRegistry({ documentRules: [] });
    expect(() =>
      r.registerDocumentRule({
        meaning: 'approved',
        permission: 'pas-une-permission',
        statuses: ['in_review'],
      }),
    ).toThrow();
    expect(() =>
      r.registerDocumentRule({
        meaning: 'approved',
        permission: 'core.document.approve',
        statuses: [],
      }),
    ).toThrow();
    expect(() =>
      r.registerSnapshotRule({
        entityModule: 'm2',
        entityType: 'psur',
        meaning: 'approved',
        permission: 'm2.psur.sign_qhp',
        designations: ['inconnue' as never],
      }),
    ).toThrow();
    const rule = {
      entityModule: 'm2' as const,
      entityType: 'psur',
      meaning: 'approved' as const,
      permission: 'm2.psur.sign_qhp',
      designations: ['qhp' as const],
    };
    r.registerSnapshotRule(rule);
    expect(r.snapshotRule('m2', 'psur', 'approved')).toBe(rule);
    expect(() => r.registerSnapshotRule(rule)).toThrow();
  });

  it('@REQ-M0-031 énoncé bilingue pour chaque signification ; déclaration versionnée', () => {
    for (const m of SIGNATURE_MEANINGS) {
      expect(SIGNATURE_STATEMENTS[m].fr.length).toBeGreaterThan(10);
      expect(SIGNATURE_STATEMENTS[m].en.length).toBeGreaterThan(10);
    }
    expect(ESIGN_DECLARATION.version).toMatch(/^\d+\.\d+$/);
  });
});

describe('stockages des réauthentifications', () => {
  it('mémoire : usage unique', async () => {
    let now = new Date('2026-12-01T15:00:00Z');
    const store = new InMemoryReauthPendingStore(() => now);
    await store.save(pending('etat-1', now.getTime() + 1_000));
    expect((await store.take('etat-1'))?.nonce).toBe('nonce-synthetique');
    expect(await store.take('etat-1')).toBeUndefined();
    const stamps = new InMemoryReauthStampStore(() => now);
    await stamps.put({ userId: 'u1', authTime: now.getTime() }, 1_000);
    now = new Date(now.getTime() + 2_000);
    expect(await stamps.take('u1')).toBeUndefined();
  });

  it('empreintes et nonce', () => {
    expect(sameDigest(sha256Hex('a'), sha256Hex('a'))).toBe(true);
    expect(sameDigest(sha256Hex('a'), sha256Hex('b'))).toBe(false);
    expect(sameDigest('court', sha256Hex('a'))).toBe(false);
    expect(claimedNonce('pas.un.jeton')).toBeUndefined();
  });

  it('jeton mal formé : refusé sans appel au fournisseur', async () => {
    const result = await verifyFreshIdentity(
      {
        verifyIdToken: () => {
          throw new Error('ne doit pas être appelé');
        },
      },
      {
        idToken: 'abc.def.ghi',
        nonceHash: sha256Hex('n'),
        user: { oidcIssuer: 'https://idp.example.test', oidcSubject: 's' },
        maxAgeSeconds: 120,
        now: new Date(),
      },
    );
    expect(result).toEqual({ ok: false, reason: 'token_malformed' });
  });

  it('échange de code : émetteur non HTTPS refusé hors boucle locale', () => {
    expect(
      () => new OidcCodeExchanger({ issuer: 'http://idp.example.test', clientId: 'c' }),
    ).toThrow();
    expect(
      () => new OidcCodeExchanger({ issuer: 'http://127.0.0.1:9', clientId: 'c' }),
    ).not.toThrow();
  });

  describe.skipIf(!REDIS_URL)('Redis', () => {
    const redis = REDIS_URL ? new Redis(REDIS_URL, { lazyConnect: true }) : undefined;
    afterAll(async () => {
      await redis?.quit();
    });

    it('demande en attente et preuve : usage unique, expiration', async () => {
      if (!redis) return;
      const prefix = `biovigil:test:${Date.now()}:`;
      const store = new RedisReauthPendingStore(redis, { prefix });
      await store.save(pending('etat-redis', Date.now() + 60_000));
      expect((await store.take('etat-redis'))?.codeVerifier).toBe('verificateur-synthetique');
      expect(await store.take('etat-redis')).toBeUndefined();
      // Aucune clé ne contient l'état en clair.
      expect(await redis.keys(`${prefix}etat-redis`)).toEqual([]);
      const stamps = new RedisReauthStampStore(redis, `${prefix}stamp:`);
      await stamps.put({ userId: 'u-redis', authTime: 1 }, 60_000);
      expect(await stamps.take('u-redis')).toEqual({ userId: 'u-redis', authTime: 1 });
      expect(await stamps.take('u-redis')).toBeUndefined();
    });
  });
});
