/**
 * Fournisseur OIDC contre l'émetteur de développement (code + PKCE, vérification du jeton),
 * adaptateur Entra ID (configuration seulement, P-05), preuve de réauthentification MFA (QO-51),
 * sessions. Données synthétiques.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DevOidcIssuer, type DevLoginProfile } from './dev-issuer.js';
import { safeReturnTo } from './login-service.js';
import {
  OidcIdentityProvider,
  assertSecureUrl,
  createEntraIdProvider,
  entraIdProviderOptions,
} from './oidc-provider.js';
import { codeChallengeS256 } from './pkce.js';
import { assertFreshMfa, freshMfaFailure } from './reauth.js';
import { InMemorySessionStore, PENDING_LOGIN_TTL_MS } from './session-store.js';
import { OidcError, type VerifiedIdentity } from './types.js';

const SUB = 'synthetic-subject-0001';
const REDIRECT = 'http://127.0.0.1:9/api/v1/m0/auth/callback';

describe('OIDC : fournisseur générique et émetteur de développement', () => {
  let issuer: DevOidcIssuer;
  let provider: OidcIdentityProvider;

  beforeAll(async () => {
    issuer = await new DevOidcIssuer({
      clientId: 'biovigil-test',
      clientSecret: 's3cret-synthetique',
    }).start();
    provider = new OidcIdentityProvider({
      name: 'dev-oidc',
      issuer: issuer.issuer,
      clientId: 'biovigil-test',
      clientSecret: 's3cret-synthetique',
    });
  });

  afterAll(async () => {
    await issuer.stop();
  });

  async function login(profile: DevLoginProfile, opts: { forceLogin?: boolean } = {}) {
    issuer.nextLogin(profile);
    const request = await provider.createAuthorizationRequest({
      redirectUri: REDIRECT,
      purpose: opts.forceLogin ? 'reauth' : 'login',
    });
    const back = await issuer.authorize(request.url);
    return { request, back };
  }

  it('REQ-M0-009 : demande avec PKCE S256, état et nonce ; jeton vérifié', async () => {
    const { request, back } = await login({ sub: SUB, email: 'a@example.test', name: 'Fictif' });
    const url = new URL(request.url);
    expect(url.searchParams.get('code_challenge')).toBe(codeChallengeS256(request.codeVerifier));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('prompt')).toBeNull();
    expect(back.searchParams.get('state')).toBe(request.state);
    const id = await provider.exchangeCode({ code: back.searchParams.get('code') ?? '', request });
    expect(id).toMatchObject({
      subject: SUB,
      mfa: true,
      authTimeClaimed: true,
      email: 'a@example.test',
    });
    expect(id.amr).toContain('mfa');
    // Code à usage unique.
    await expect(
      provider.exchangeCode({ code: back.searchParams.get('code') ?? '', request }),
    ).rejects.toMatchObject({ reason: 'token_exchange_failed' });
  });

  it('réauthentification : prompt=login et max_age=0', async () => {
    const { request } = await login({ sub: SUB }, { forceLogin: true });
    const url = new URL(request.url);
    expect(url.searchParams.get('prompt')).toBe('login');
    expect(url.searchParams.get('max_age')).toBe('0');
  });

  it('refuse un vérificateur PKCE faux, un nonce, une audience, une signature ou un émetteur altérés', async () => {
    {
      const { request, back } = await login({ sub: SUB });
      await expect(
        provider.exchangeCode({
          code: back.searchParams.get('code') ?? '',
          request: { ...request, codeVerifier: 'faux-verificateur-synthetique-0000000000000' },
        }),
      ).rejects.toMatchObject({ reason: 'token_exchange_failed' });
    }
    const cases: [DevLoginProfile['tamper'], string][] = [
      [{ nonce: 'autre' }, 'nonce_mismatch'],
      [{ audience: 'autre-client' }, 'id_token_invalid'],
      [{ foreignKey: true }, 'id_token_invalid'],
      [{ issuer: 'http://127.0.0.1:1' }, 'id_token_invalid'],
      [{ expiredSeconds: 600 }, 'id_token_invalid'],
    ];
    for (const [tamper, reason] of cases) {
      const { request, back } = await login({ sub: SUB, tamper });
      await expect(
        provider.exchangeCode({ code: back.searchParams.get('code') ?? '', request }),
      ).rejects.toMatchObject({ reason });
    }
    const denied = await login({ sub: SUB, deny: true });
    expect(denied.back.searchParams.get('error')).toBe('access_denied');
  });

  it('MFA : amr sans mfa = pas de MFA ; contexte d’authentification accepté', async () => {
    const { request, back } = await login({ sub: SUB, amr: ['pwd'] });
    expect(
      (await provider.exchangeCode({ code: back.searchParams.get('code') ?? '', request })).mfa,
    ).toBe(false);
    const withContext = new OidcIdentityProvider({
      name: 'dev-oidc',
      issuer: issuer.issuer,
      clientId: 'biovigil-test',
      clientSecret: 's3cret-synthetique',
      mfa: { authContextClassRef: 'c1' },
      subjectClaim: 'oid',
      expectedTenantId: '00000000-0000-4000-8000-000000000001',
    });
    issuer.nextLogin({
      sub: 'pairwise',
      amr: ['pwd'],
      acrs: ['c1'],
      tid: '00000000-0000-4000-8000-000000000001',
      extraClaims: { oid: 'synthetic-oid-1' },
    });
    const r = await withContext.createAuthorizationRequest({
      redirectUri: REDIRECT,
      purpose: 'login',
    });
    const b = await issuer.authorize(r.url);
    const id = await withContext.exchangeCode({
      code: b.searchParams.get('code') ?? '',
      request: r,
    });
    expect(id).toMatchObject({
      subject: 'synthetic-oid-1',
      mfa: true,
      tenantId: '00000000-0000-4000-8000-000000000001',
    });
    issuer.nextLogin({
      sub: 'x',
      tid: '00000000-0000-4000-8000-000000000999',
      extraClaims: { oid: 'o' },
    });
    const r2 = await withContext.createAuthorizationRequest({
      redirectUri: REDIRECT,
      purpose: 'login',
    });
    const b2 = await issuer.authorize(r2.url);
    await expect(
      withContext.exchangeCode({ code: b2.searchParams.get('code') ?? '', request: r2 }),
    ).rejects.toMatchObject({ reason: 'tenant_mismatch' });
    issuer.nextLogin({ sub: 'x' });
    const r3 = await withContext.createAuthorizationRequest({
      redirectUri: REDIRECT,
      purpose: 'login',
    });
    const b3 = await issuer.authorize(r3.url);
    await expect(
      withContext.exchangeCode({ code: b3.searchParams.get('code') ?? '', request: r3 }),
    ).rejects.toBeInstanceOf(OidcError);
  });

  it('déconnexion de l’IdP et découverte en échec', async () => {
    expect(
      await provider.endSessionUrl({ postLogoutRedirectUri: 'http://127.0.0.1:9/' }),
    ).toContain('/logout');
    const broken = new OidcIdentityProvider({
      name: 'x',
      issuer: 'http://127.0.0.1:1',
      clientId: 'c',
    });
    await expect(
      broken.createAuthorizationRequest({ redirectUri: REDIRECT, purpose: 'login' }),
    ).rejects.toMatchObject({
      reason: 'discovery_failed',
    });
    expect(() => assertSecureUrl('http://idp.example.test/')).toThrow(OidcError);
    expect(assertSecureUrl('https://idp.example.test/').protocol).toBe('https:');
    expect(() => new DevOidcIssuer({ clientId: 'c', nodeEnv: 'production' })).toThrow();
  });
});

describe('adaptateur Entra ID (configuré, non testé contre un vrai locataire : P-05)', () => {
  const tenantId = '00000000-0000-4000-8000-0000000000aa';

  it('émetteur v2.0 du locataire, oid, tid, MFA par amr ou contexte', () => {
    const o = entraIdProviderOptions({ tenantId, clientId: 'app-id', mfaAuthContext: 'c1' });
    expect(o.issuer).toBe(`https://login.microsoftonline.com/${tenantId}/v2.0`);
    expect(o).toMatchObject({
      subjectClaim: 'oid',
      expectedTenantId: tenantId,
      algorithms: ['RS256'],
    });
    expect(o.mfa).toEqual({ amrValues: ['mfa'], authContextClassRef: 'c1' });
    const claims = JSON.parse(
      o.extraAuthorizationParams?.({ redirectUri: REDIRECT, purpose: 'reauth' }).claims ?? '{}',
    );
    expect(claims).toEqual({ id_token: { acrs: { essential: true, value: 'c1' } } });
    expect(
      entraIdProviderOptions({ tenantId, clientId: 'a' }).extraAuthorizationParams,
    ).toBeUndefined();
    expect(() => entraIdProviderOptions({ tenantId: 'common', clientId: 'a' })).toThrow();
    expect(createEntraIdProvider({ tenantId, clientId: 'a' }).name).toBe('entra-id');
  });
});

describe('QO-51 : preuve de réauthentification pour la signature', () => {
  const now = new Date('2026-12-01T15:00:00.000Z');
  const base: VerifiedIdentity = {
    issuer: 'https://idp.example.test',
    subject: SUB,
    authTime: new Date(now.getTime() - 60_000),
    authTimeClaimed: true,
    amr: ['pwd', 'mfa'],
    acrs: [],
    mfa: true,
  };
  const expected = { issuer: base.issuer, subject: SUB, now };

  it('MFA et auth_time ≤ 120 s exigés, même utilisateur', () => {
    expect(freshMfaFailure(base, expected)).toBeUndefined();
    expect(() => assertFreshMfa(base, expected)).not.toThrow();
    expect(
      freshMfaFailure({ ...base, authTime: new Date(now.getTime() - 121_000) }, expected),
    ).toBe('auth_too_old');
    expect(
      freshMfaFailure({ ...base, authTime: new Date(now.getTime() + 120_000) }, expected),
    ).toBe('auth_too_old');
    expect(freshMfaFailure({ ...base, authTimeClaimed: false }, expected)).toBe(
      'auth_time_missing',
    );
    expect(freshMfaFailure({ ...base, mfa: false }, expected)).toBe('mfa_missing');
    expect(freshMfaFailure({ ...base, subject: 'autre' }, expected)).toBe('subject_mismatch');
    expect(() => assertFreshMfa({ ...base, mfa: false }, expected)).toThrow(
      expect.objectContaining({ code: 'REAUTH_FAILED' }),
    );
  });
});

describe('sessions et redirections', () => {
  it('jeton tourné, ancien invalide ; connexion en cours à usage unique et expirée', async () => {
    let t = new Date('2026-12-01T15:00:00.000Z');
    const store = new InMemorySessionStore(() => t);
    const rec = {
      userId: 'u',
      issuer: 'i',
      subject: 's',
      createdAt: t,
      lastSeenAt: t,
      rotatedAt: t,
      authTime: t,
      amr: [],
      mfa: true,
    };
    const { token, session } = await store.create(rec);
    expect((await store.find(token))?.id).toBe(session.id);
    const next = await store.rotate(token, t);
    expect(next).toBeDefined();
    expect(await store.find(token)).toBeUndefined();
    expect((await store.find(next ?? ''))?.id).toBe(session.id);
    expect(await store.rotate('inconnu', t)).toBeUndefined();
    await store.create({ ...rec, userId: 'v' });
    expect((await store.destroyForUser('v')).length).toBe(1);
    const pending = {
      url: 'u',
      state: 'st',
      nonce: 'n',
      codeVerifier: 'v',
      redirectUri: 'r',
      purpose: 'login' as const,
      createdAt: t,
      returnTo: '/',
    };
    await store.savePending(pending);
    expect(await store.takePending('st')).toBeDefined();
    expect(await store.takePending('st')).toBeUndefined();
    await store.savePending(pending);
    t = new Date(t.getTime() + PENDING_LOGIN_TTL_MS + 1);
    expect(await store.takePending('st')).toBeUndefined();
  });

  it('returnTo : chemin local seulement', () => {
    expect(safeReturnTo('/documents?x=1')).toBe('/documents?x=1');
    expect(safeReturnTo('//evil.example')).toBe('/');
    expect(safeReturnTo('/\\evil')).toBe('/');
    expect(safeReturnTo('https://evil.example')).toBe('/');
    expect(safeReturnTo(undefined)).toBe('/');
  });
});
