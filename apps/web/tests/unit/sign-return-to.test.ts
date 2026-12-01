import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readSignContext,
  reauthState,
  safeReturnTo,
  saveSignContext,
  signStorageIds,
} from '../../app/[locale]/(core)/documents/_lib/sign-context';
import { readM1SignIntent, startM1Signature } from '../../app/[locale]/(pv)/pv/_lib/sign';
import { readM6SignIntent, startM6Signature } from '../../app/[locale]/(submissions)/_lib/sign';

// Adresse de retour de la réauthentification (décision 2026-11-29b « A ») : chemins internes seulement.
describe('safeReturnTo', () => {
  it('accepte un chemin interne de la liste blanche, préfixé de la langue', () => {
    expect(safeReturnTo('fr', '/pv/sign/callback')).toBe('/fr/pv/sign/callback');
    expect(safeReturnTo('en', '/documents/sign/callback')).toBe('/en/documents/sign/callback');
  });

  it.each([
    'https://exemple.test/pv',
    '//exemple.test/pv/sign',
    '/pv//exemple.test',
    '/pv/../admin',
    '/pv/sign?x=1',
    '/pv/sign#x',
    '/admin/users',
    'pv/sign/callback',
    '/PV/sign',
    '',
  ])('refuse %s', (value) => {
    expect(safeReturnTo('fr', value)).toBeUndefined();
  });

  it('refuse une langue inconnue', () => {
    expect(safeReturnTo('xx', '/pv/sign/callback')).toBeUndefined();
    expect(safeReturnTo('fr', undefined)).toBeUndefined();
  });
});

// Retour réel de l'IdP : `state` OIDC tiré au hasard par le serveur, distinct du défi.
describe('contexte de signature retrouvé au retour de l’IdP', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const challengeId = '019acb00-0000-7000-8000-0000000000c1';
  const reauthUrl = `http://127.0.0.1:4100/authorize?client_id=x&state=OIDCSTATE123&nonce=n`;

  it('extrait le state OIDC de l’adresse de l’IdP', () => {
    expect(reauthState(reauthUrl)).toBe('OIDCSTATE123');
    expect(reauthState('pas une url')).toBeUndefined();
    expect(signStorageIds(challengeId, reauthUrl)).toEqual([challengeId, 'OIDCSTATE123']);
    expect(signStorageIds(challengeId)).toEqual([challengeId]);
  });

  it('la langue de départ (en) est retrouvée par le state reçu au retour', () => {
    saveSignContext(
      challengeId,
      { documentId: 'd', versionId: 'v', meaning: 'approved', locale: 'en' },
      reauthUrl,
    );
    expect(readSignContext('OIDCSTATE123')?.locale).toBe('en');
    expect(readSignContext(challengeId)?.locale).toBe('en');
  });

  it('M6 : intention et retour de module retrouvés par le state', () => {
    startM6Signature(
      { challengeId, reauthUrl, meaning: 'submitted' },
      { kind: 'package', packageId: 'p1' },
      'en',
      () => undefined,
    );
    expect(readM6SignIntent('OIDCSTATE123')).toEqual({ kind: 'package', packageId: 'p1' });
    const ctx = readSignContext('OIDCSTATE123');
    expect(safeReturnTo(ctx!.locale, ctx!.returnTo)).toBe('/en/submissions/sign/callback');
  });

  it('M1 : intention retrouvée par le state', () => {
    startM1Signature(
      { challengeId, reauthUrl, meaning: 'approved' },
      { kind: 'case', caseId: 'c1', versionNo: 1, meaning: 'approved' },
      'en',
      () => undefined,
    );
    expect(readM1SignIntent('OIDCSTATE123')).toMatchObject({ kind: 'case', caseId: 'c1' });
  });
});
