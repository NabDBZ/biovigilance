import { describe, expect, it } from 'vitest';
import { safeReturnTo } from '../../app/[locale]/(core)/documents/_lib/sign-context';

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
