import { describe, expect, it } from 'vitest';
import { devServiceToken, serviceAccountEnv } from '../src/service-accounts.js';

const m2 = {
  id: '019acb00-0000-7000-9000-00000000a2c2',
  role: 'svc_m2_safety',
  permissions: ['core.deadline.read', 'm6.submission.request'],
};
const m4 = {
  id: '019acb00-0000-7000-9000-00000000a4c4',
  role: 'svc_m4_supply',
  permissions: ['m4.job.run'],
};

describe('comptes de service du démarrage local', () => {
  it('jeton du bouchon dev-stub : compte de service, rôle propre svc_… et permissions techniques', () => {
    const token = devServiceToken(m2);
    expect(token.startsWith('dev-stub.')).toBe(true);
    const claims = JSON.parse(Buffer.from(token.slice(9), 'base64url').toString('utf8'));
    // Le rôle propre identifie le module appelant pour M6 (`sourceModule`, INT-02) ; il ne porte
    // aucune permission (aucun rôle RBAC).
    expect(claims).toEqual({
      sub: m2.id,
      kind: 'service',
      roles: ['svc_m2_safety'],
      permissions: m2.permissions,
    });
  });

  it('variables des modules par rôle ; l’environnement existant l’emporte', () => {
    const { env, tokens } = serviceAccountEnv(
      [m2, m4, { id: 'x', role: 'svc_inconnu', permissions: [] }],
      'http://localhost:3601',
      { M4_API_BASE_URL: 'http://ailleurs' },
    );
    expect(Object.keys(tokens).sort()).toEqual(['svc_m2_safety', 'svc_m4_supply']);
    expect(env.M2_SERVICE_ACCOUNT_ID).toBe(m2.id);
    expect(env.M2_WORKER_SERVICE_TOKEN).toBe(tokens.svc_m2_safety);
    expect(env.M2_INTERNAL_API_URL).toBe('http://localhost:3601');
    expect(env.M2_SERVICE_TOKEN).toBe(tokens.svc_m2_safety);
    expect(env.M2_M1_BASE_URL).toBe('http://localhost:3601');
    expect(env.M4_SERVICE_TOKEN).toBe(tokens.svc_m4_supply);
    expect(env.M4_WORKER_TOKEN).toBe(tokens.svc_m4_supply);
    expect(env.M4_M6_BASE_URL).toBe('http://localhost:3601');
    expect(env.M4_API_BASE_URL).toBe('http://ailleurs');
  });
});
