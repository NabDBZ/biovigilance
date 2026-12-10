// Activation du MedDRA fictif de développement (dev:all) : parcours signé de M1, jamais en
// production, jamais une version réelle ni une bascule d'une version déjà active.
import { describe, expect, it } from 'vitest';
import {
  DEV_MEDDRA_VERSION,
  activateSyntheticMeddra,
  type SigningSession,
} from '../src/prepare.js';

type Version = { version: string; active: boolean; filesSha256: string[] };

function fakeSession(versions: Version[]) {
  const calls: string[] = [];
  const session: SigningSession = {
    async ok<T>(method: string, path: string, body?: unknown): Promise<T> {
      calls.push(`${method} ${path}${body ? ` ${JSON.stringify(body)}` : ''}`);
      if (method === 'GET') return versions as T;
      if (path.endsWith('/sign-challenge')) {
        return { challengeId: 'c1', reauthUrl: 'http://issuer.test/r' } as T;
      }
      return {} as T;
    },
    async esignProof(challenge) {
      return { challengeId: challenge.challengeId, oidcToken: 'synth' };
    },
  };
  return { session, calls };
}

const synthetic: Version = { version: DEV_MEDDRA_VERSION, active: false, filesSha256: [] };
const DEV = { NODE_ENV: 'development' };

describe('activation du MedDRA fictif (développement)', () => {
  it('signe l’activation par le parcours de M1 quand aucune version n’est active', async () => {
    const { session, calls } = fakeSession([synthetic]);
    expect(await activateSyntheticMeddra(session, DEV)).toBe('activated');
    expect(calls).toEqual([
      'GET /m1/meddra/versions',
      `POST /m1/meddra/versions/${DEV_MEDDRA_VERSION}/sign-challenge`,
      `POST /m1/meddra/versions/${DEV_MEDDRA_VERSION}/activate {"esign":{"challengeId":"c1","oidcToken":"synth"}}`,
    ]);
  });

  it('idempotent ; ne bascule jamais une autre version active ; ignore une version réelle', async () => {
    const active = fakeSession([{ ...synthetic, active: true }]);
    expect(await activateSyntheticMeddra(active.session, DEV)).toBe('already_active');
    const other = fakeSession([synthetic, { version: '28.0', active: true, filesSha256: ['a'] }]);
    expect(await activateSyntheticMeddra(other.session, DEV)).toBe('other_active');
    // Même numéro mais chargée depuis des fichiers (empreintes) : pas le jeu fictif.
    const real = fakeSession([{ ...synthetic, filesSha256: ['a'.repeat(64)] }]);
    expect(await activateSyntheticMeddra(real.session, DEV)).toBe('absent');
    for (const f of [active, other, real]) expect(f.calls).toEqual(['GET /m1/meddra/versions']);
  });

  it('refusée en production', async () => {
    const { session, calls } = fakeSession([synthetic]);
    await expect(activateSyntheticMeddra(session, { NODE_ENV: 'production' })).rejects.toThrow(
      /production/,
    );
    expect(calls).toEqual([]);
  });
});
