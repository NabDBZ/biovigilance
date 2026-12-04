import { describe, expect, it } from 'vitest';
import { DEMO_MARK, DEMO_STEPS, devUserToken } from '../src/demo-data.js';

describe('données de démonstration (SYNTHÉTIQUE)', () => {
  it('jeton du bouchon de développement : utilisateur, rôle et employee', () => {
    const token = devUserToken('019acb00-0000-7000-8000-000000000606', 'qa');
    expect(token.startsWith('dev-stub.')).toBe(true);
    const claims = JSON.parse(Buffer.from(token.slice(9), 'base64url').toString('utf8'));
    expect(claims).toEqual({
      sub: '019acb00-0000-7000-8000-000000000606',
      kind: 'user',
      roles: ['qa', 'employee'],
    });
  });

  it('une étape par module M0 à M7 (M6 : profil de l’entreprise seulement) puis IA (RSA fictif, flag inchangé)', () => {
    expect(DEMO_MARK).toBe('SYNTHÉTIQUE');
    expect(DEMO_STEPS.map((s) => s.module)).toEqual([
      'M0',
      'M0',
      'M1',
      'M2',
      'M3',
      'M4',
      'M5',
      'M6',
      'M7',
      'IA',
    ]);
  });
});
