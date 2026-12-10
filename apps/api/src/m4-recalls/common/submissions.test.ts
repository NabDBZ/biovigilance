// Demande de soumission de M4 à M6 par le compte de service `svc_m4_supply` (INT-02) : le module
// appelant est reconnu par M6 et un refus en aval devient une erreur typée (jamais un 500).
// Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { loadApiConfig } from '../../m0-core/core.module/index.js';
import { DevOidcStubAuthenticator, devStubToken } from '../../m0-core/context/authenticator.js';
import { ManifestRegistry } from '../../m0-core/manifest-loader/index.js';
import { serviceAccountModule } from '../../m6-submissions/submissions/submission.service.js';
import { M4_SERVICE_ROLE } from '../../modules/m4.js';
import { HttpM6SubmissionPort } from './submissions.js';

const SVC = '019acb00-0000-7000-9000-00000000a4c4' as UUID;
const body = {
  sourceModule: 'm4' as const,
  sourceRef: 'm4:recall:synthetique',
  authority: 'HC_ROEB' as const,
  documentVersionIds: [],
};

function stub() {
  const config = loadApiConfig({
    DATABASE_URL: 'postgresql://synthetique:synthetique@localhost:5432/synthetique',
    NODE_ENV: 'test',
    OIDC_MODE: 'dev-stub',
  });
  return new DevOidcStubAuthenticator(config, new ManifestRegistry());
}

function fetchReturning(status: number, payload: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;
}

describe('M4 → M6 : compte de service et refus en aval', () => {
  it('jeton du compte de service : son rôle propre svc_m4_supply identifie le module m4 pour M6', async () => {
    const auth = stub();
    const actor = await auth.authenticateHeader(
      `Bearer ${devStubToken({ sub: SVC, kind: 'service', roles: [M4_SERVICE_ROLE], permissions: [] })}`,
    );
    expect(actor).toMatchObject({ kind: 'service', roles: [M4_SERVICE_ROLE] });
    // Cause du 500 : sans rôle propre, M6 ne déduisait aucun module (SOURCE_MODULE_MISMATCH).
    expect(serviceAccountModule(actor!)).toBe('m4');
    // Un rôle RBAC n'est jamais accordé à un compte de service ; un rôle svc_… jamais à un
    // utilisateur.
    const mixed = await auth.authenticateHeader(
      `Bearer ${devStubToken({ sub: SVC, kind: 'service', roles: ['qa', M4_SERVICE_ROLE] })}`,
    );
    expect(mixed?.roles).toEqual([M4_SERVICE_ROLE]);
    const user = await auth.authenticateHeader(
      `Bearer ${devStubToken({ sub: SVC, roles: ['qa', M4_SERVICE_ROLE] })}`,
    );
    expect(user?.roles).toEqual(['qa']);
  });

  it('403 de M6 (compte de service refusé) : M4_SUBMISSION_REFUSED typé, sans 500', async () => {
    const port = new HttpM6SubmissionPort(
      'http://m6.test',
      async () => 'jeton-synthetique',
      fetchReturning(403, {
        error: {
          code: 'FORBIDDEN',
          i18nKey: 'm6.errors.source_module_mismatch',
          details: { reason: 'SOURCE_MODULE_MISMATCH', sourceModule: 'm4' },
        },
      }),
    );
    await expect(port.request(body)).rejects.toMatchObject({
      code: 'INVALID_STATE',
      httpStatus: 409,
      i18nKey: 'm4.errors.m4_submission_refused',
      details: {
        reason: 'M4_SUBMISSION_REFUSED',
        downstreamStatus: 403,
        downstreamCode: 'FORBIDDEN',
        downstreamReason: 'SOURCE_MODULE_MISMATCH',
      },
    });
  });

  it('refus métier de M6 conservé ; M6 en erreur ou injoignable : mode dégradé typé', async () => {
    const business = new HttpM6SubmissionPort(
      'http://m6.test',
      async () => 'jeton-synthetique',
      fetchReturning(409, {
        error: {
          code: 'INVALID_STATE',
          i18nKey: 'm6.errors.document_version_not_signed',
          details: { reason: 'DOCUMENT_VERSION_NOT_SIGNED' },
        },
      }),
    );
    await expect(business.request(body)).rejects.toMatchObject({
      code: 'INVALID_STATE',
      i18nKey: 'm6.errors.document_version_not_signed',
      details: { reason: 'DOCUMENT_VERSION_NOT_SIGNED', via: 'm6' },
    });
    const down = new HttpM6SubmissionPort(
      'http://m6.test',
      async () => 'jeton-synthetique',
      fetchReturning(503, 'indisponible'),
    );
    await expect(down.request(body)).rejects.toMatchObject({
      details: { reason: 'M4_SUBMISSION_UNAVAILABLE', downstreamStatus: 503 },
    });
    const unreachable = new HttpM6SubmissionPort(
      'http://m6.test',
      async () => 'jeton-synthetique',
      (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    );
    await expect(unreachable.request(body)).rejects.toMatchObject({
      details: { reason: 'M4_SUBMISSION_UNAVAILABLE', downstreamStatus: 0 },
    });
  });
});
