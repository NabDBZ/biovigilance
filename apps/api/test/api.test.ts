/**
 * Coquille API (lot M0-09) : module factice enregistré par manifeste, garde 401/403/200, erreurs
 * sans PII, contexte de requête, santé, inventaire et OpenAPI.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorResponseSchema, m0Api, type UUID } from '@biovigil/contracts';
import { createInMemoryCore, CORE_SERVICE_TOKENS as TESTING_TOKENS } from '@biovigil/testing';
import { createApiApplication } from '../src/app.module.js';
import { devStubToken } from '../src/m0-core/context/authenticator.js';
import { AUTHZ_SERVICE_TOKEN } from '@biovigil/identity/guard';
import { CORE_SERVICE_TOKENS, loadApiConfig } from '../src/m0-core/core.module/index.js';
import { TASK_SERVICE } from '../src/m0-core/tasks/index.js';
import {
  PII_CANARY,
  SyntheticModule,
  syntheticManifest,
  syntheticRoutes,
} from './fixtures/synthetic.module.js';

const env = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://synthetique:synthetique@localhost:5432/synthetique',
  DATA_REGION: 'canada-east-test',
  OIDC_MODE: 'dev-stub',
};
const userId = '0190b000-0000-7000-8000-00000000a0a1' as UUID;
const bearer = (roles: string[]) =>
  `Bearer ${devStubToken({ sub: userId, roles: roles as never })}`;

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await createApiApplication({
    config: loadApiConfig(env),
    modules: [
      { manifest: syntheticManifest, nestModule: SyntheticModule, routes: syntheticRoutes },
    ],
  });
});

afterAll(async () => {
  await app.close();
});

const get = (url: string, headers: Record<string, string> = {}) =>
  app.inject({ method: 'GET', url, headers });

describe('REQ-M0-009 : garde des permissions sur un endpoint de module enregistré par manifeste', () => {
  const url = '/api/v1/m1/synthetic-cases/0190b000-0000-7000-8000-000000000c01';

  it('401 sans identité', async () => {
    const res = await get(url);
    expect(res.statusCode).toBe(401);
    const body = errorResponseSchema.parse(res.json());
    expect(body.error.code).toBe('UNAUTHENTICATED');
    expect(body.error.i18nKey).toBe('errors.auth.authentication_required');
    expect(body.error.correlationId).toBe(res.headers['x-correlation-id']);
  });

  it('401 avec un jeton mal formé', async () => {
    expect((await get(url, { authorization: 'Bearer dev-stub.pas-du-json' })).statusCode).toBe(401);
    expect((await get(url, { authorization: 'Basic abc' })).statusCode).toBe(401);
  });

  it('403 sans la permission', async () => {
    const res = await get(url, { authorization: bearer(['regulatory_affairs']) });
    expect(res.statusCode).toBe(403);
    expect(errorResponseSchema.parse(res.json()).error).toMatchObject({
      code: 'FORBIDDEN',
      details: { permission: 'm1.synthetic_case.read' },
    });
  });

  it('200 avec la permission (rôle par défaut du manifeste), contexte transmis', async () => {
    const res = await get(url, {
      authorization: bearer(['pv_specialist']),
      'x-correlation-id': 'corr-synthetique-1',
      'accept-language': 'en-CA,en;q=0.9',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      actorId: userId,
      locale: 'en',
      correlationId: 'corr-synthetique-1',
    });
    expect(res.headers['x-correlation-id']).toBe('corr-synthetique-1');
  });

  it('refuse un endpoint sans déclaration d’accès (refus par défaut)', async () => {
    const res = await get('/api/v1/m1/synthetic-cases/undeclared/access', {
      authorization: bearer(['pv_head', 'qa']),
    });
    expect(res.statusCode).toBe(403);
    expect(res.body).not.toContain('leaked');
  });

  it('compte de service : permissions nominatives seulement', async () => {
    const token = devStubToken({
      sub: userId,
      kind: 'service',
      roles: ['pv_head'],
      permissions: ['m1.synthetic_case.read'],
    });
    expect((await get(url, { authorization: `Bearer ${token}` })).statusCode).toBe(200);
    const none = devStubToken({ sub: userId, kind: 'service', roles: ['pv_head'] });
    expect((await get(url, { authorization: `Bearer ${none}` })).statusCode).toBe(403);
  });
});

describe('REQ-M0-060 : erreurs normalisées sans PII', () => {
  const post = (path: string, payload: unknown = {}) =>
    app.inject({
      method: 'POST',
      url: `/api/v1/m1/synthetic-cases/${path}`,
      headers: { authorization: bearer(['pv_head']), 'content-type': 'application/json' },
      payload: JSON.stringify(payload),
    });

  it('erreur interne : 500, aucun message ni pile', async () => {
    const res = await post('crash');
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain(PII_CANARY);
    expect(res.body).not.toContain('patient');
    expect(errorResponseSchema.parse(res.json()).error.i18nKey).toBe('errors.internal');
  });

  it('erreur de validation : chemins et codes seulement, jamais la valeur reçue', async () => {
    const res = await post('validate', { seriousness: PII_CANARY, extra: PII_CANARY });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain(PII_CANARY);
    const body = errorResponseSchema.parse(res.json());
    expect(body.error.code).toBe('VALIDATION');
    expect(JSON.stringify(body.error.details)).toContain('seriousness');
  });

  it('corps JSON invalide : 400 normalisé', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/m1/synthetic-cases/validate',
      headers: { authorization: bearer(['pv_head']), 'content-type': 'application/json' },
      payload: `{"x": "${PII_CANARY}"`,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain(PII_CANARY);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('VALIDATION');
  });

  it('erreur métier : code, clé i18n et détails du contrat', async () => {
    const res = await post('business-error');
    expect(res.statusCode).toBe(409);
    expect(errorResponseSchema.parse(res.json()).error).toMatchObject({
      code: 'INVALID_STATE',
      i18nKey: 'errors.m1.synthetic_case.closed',
    });
  });

  it('route inconnue : 404 normalisé', async () => {
    const res = await get('/api/v1/inexistant');
    expect(res.statusCode).toBe(404);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe('NOT_FOUND');
  });
});

describe('REQ-M0-003 : santé, inventaire et OpenAPI', () => {
  it('santé publique', async () => {
    const res = await get('/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(m0Api.healthResponseSchema.parse(res.json()).status).toBe('ok');
    expect((await get('/api/v1/m0/health/live')).statusCode).toBe(200);
    expect((await get('/api/v1/m0/health/ready')).json()).toMatchObject({ checks: { api: 'ok' } });
  });

  it('inventaire : version, région déclarée, aucun secret ; permission `core.system.info`', async () => {
    expect((await get('/api/v1/system/info')).statusCode).toBe(401);
    expect(
      (await get('/api/v1/system/info', { authorization: bearer(['pv_head']) })).statusCode,
    ).toBe(403);
    const res = await get('/api/v1/system/info', { authorization: bearer(['qa']) });
    expect(res.statusCode).toBe(200);
    const info = m0Api.systemInfoResponseSchema.parse(res.json());
    expect(info.dataRegion).toBe('canada-east-test');
    expect(info.application.version).toBe('0.1.0');
    expect(info.contractsVersion).toBe('0.3.0');
    expect(res.body).not.toContain('synthetique:synthetique');
    expect(res.body).not.toContain('postgresql');
    expect(
      (await get('/api/v1/m0/system/info', { authorization: bearer(['qa']) })).statusCode,
    ).toBe(200);
  });

  it('OpenAPI généré depuis les contrats (dev et test), routes des modules comprises', async () => {
    const res = await get('/api/v1/openapi.json');
    expect(res.statusCode).toBe(200);
    const doc = res.json() as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe('3.0.3');
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/api/v1/m0/system/info', '/api/v1/m1/synthetic-cases/{id}']),
    );
  });
});

describe('cohérence des jetons d’injection', () => {
  it('identiques à ceux de @biovigil/testing', () => {
    expect(CORE_SERVICE_TOKENS).toEqual(TESTING_TOKENS);
    // Contrats 0.3.0 : une seule source (`@biovigil/contracts`), y compris pour les tâches.
    expect(CORE_SERVICE_TOKENS.authz).toBe(AUTHZ_SERVICE_TOKEN);
    expect(TASK_SERVICE).toBe(CORE_SERVICE_TOKENS.tasks);
  });
});

describe('injection de l’autorisation simulée de @biovigil/testing', () => {
  it('la garde utilise l’AuthzService fourni (politique ABAC restrictive)', async () => {
    const core = createInMemoryCore({ manifests: [syntheticManifest] });
    core.authz.registerPolicy({
      permission: 'm1.synthetic_case.read',
      evaluate: ({ actor }) => !actor.roles.includes('pv_specialist'),
      descriptionKey: 'policies.synthetic',
    });
    const other = await createApiApplication({
      config: loadApiConfig(env),
      modules: [{ manifest: syntheticManifest, nestModule: SyntheticModule }],
      authz: core.authz,
    });
    try {
      const url = '/api/v1/m1/synthetic-cases/0190b000-0000-7000-8000-000000000c01';
      const as = (roles: string[]) =>
        other.inject({ method: 'GET', url, headers: { authorization: bearer(roles) } });
      expect((await as(['pv_specialist'])).statusCode).toBe(403);
      expect((await as(['pv_head'])).statusCode).toBe(200);
    } finally {
      await other.close();
    }
  });
});
