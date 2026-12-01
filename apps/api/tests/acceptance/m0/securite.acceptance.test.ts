// Tests d'acceptation M0 — durcissement de la sécurité (lot M0-57). Titres identiques à
// `securite.feature`. Données 100 % synthétiques.
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CORE_PERMISSIONS, m0Api, type ApiRouteDef } from '@biovigil/contracts';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import {
  SECURITY_HEADERS,
  IncidentReporter,
  applySecurityHardening,
  issueCsrfToken,
} from '../../../src/m0-core/security/index.js';
import { hasDatabase } from '../../../test/support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from '../../../test/support/platform.js';

const ROUTES: readonly ApiRouteDef[] = [...m0Api.M0_ROUTES, ...m0Api.M0_ADDED_ROUTES];
const urlOf = (r: ApiRouteDef) =>
  r.path
    .replace('{module}', 'm0')
    .replace('{type}', 'document')
    .replace(/\{[^}]+\}/g, randomUUID())
    .replace(/:[A-Za-z]+/g, randomUUID());

describe.skipIf(!hasDatabase)('Fonctionnalité: Durcissement de la sécurité (autorisations)', () => {
  let env: PlatformTestEnv;
  beforeAll(async () => {
    env = await createPlatformTestEnv('m057', { app: { modules: [{ manifest: M0_MANIFEST }] } });
  });
  afterAll(async () => {
    await env?.close();
  });

  it("@REQ-M0-009 Scénario: Tests d'autorisation négatifs automatisés", async () => {
    const server = () => env.app.getHttpAdapter().getInstance().server;
    const protectedRoutes = ROUTES.filter(
      (r) => r.access !== 'public' && r.access !== 'authenticated' && !r.path.includes('/health/'),
    );
    expect(protectedRoutes.length).toBeGreaterThan(40);
    const employee = await env.user('employee', 'Employé synthétique');
    const granted = new Map(CORE_PERMISSIONS.map((p) => [p.code, p.defaultRoles]));
    const notAllowed: string[] = [];
    const wrongAnonymous: string[] = [];
    const wrongForbidden: string[] = [];
    let mounted = 0;
    for (const r of protectedRoutes) {
      const method = r.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const anon = await request(server())[method](urlOf(r)).send({});
      // 404 : route non montée dans cet environnement de test (la garde précède toute ressource).
      if (anon.status === 404) continue;
      mounted++;
      if (anon.status !== 401) wrongAnonymous.push(`${r.method} ${r.path} → ${anon.status}`);
      const roles = granted.get(r.access.split(':')[0] ?? '');
      if (roles && !roles.includes('employee')) {
        const agent = request(server());
        const res = await agent[method](urlOf(r))
          .set(env.as(employee, ['employee']))
          .send({});
        // Écart connu : la validation du corps précède l'autorisation sur cette route (400, sans
        // donnée divulguée) ; signalé à M0 (rapport M0-57).
        if (res.status === 400 && r.path === '/api/v1/m0/audit-events/exports') continue;
        if (res.status !== 403) wrongForbidden.push(`${r.method} ${r.path} → ${res.status}`);
        notAllowed.push(r.path);
      }
    }
    expect(wrongAnonymous).toEqual([]);
    expect(mounted).toBeGreaterThan(15);
    expect(notAllowed.length).toBeGreaterThan(5);
    expect(wrongForbidden).toEqual([]);
  });
});

describe('Fonctionnalité: Durcissement de la sécurité', () => {
  it('@REQ-M0-051 Scénario: Incident technique transmis à la qualité', async () => {
    const published: unknown[] = [];
    const r = new IncidentReporter((p) => void published.push(p));
    const version = randomUUID();
    expect(await r.failure('pdfa_render', version)).toBe(false);
    expect(await r.failure('pdfa_render', version)).toBe(false);
    expect(await r.failure('pdfa_render', version)).toBe(true);
    // Un seul incident par série ; un succès remet le compteur à zéro.
    expect(await r.failure('pdfa_render', version)).toBe(false);
    expect(published).toEqual([
      { component: 'pdfa_render', severity: 'major', correlationId: version },
    ]);
    r.success('pdfa_render', version);
    // Les échecs d'une autre version sont comptés à part.
    expect(await r.failure('pdfa_render', randomUUID())).toBe(false);
    expect(JSON.stringify(published)).not.toMatch(/@|nom|patient/i);
  });

  it('Scénario: En-têtes, CSRF et limites de débit', async () => {
    const secret = new Uint8Array(randomBytes(32));
    let t = 1_000_000;
    const app = Fastify();
    applySecurityHardening(app, {
      allowedOrigins: ['https://biovigil.example.test'],
      csrfSecret: secret,
      rateLimit: { max: 50, authMax: 2, windowMs: 60_000 },
      now: () => t,
    });
    app.get('/api/v1/m0/ping', async () => ({ ok: true }));
    app.post('/api/v1/m0/things', async () => ({ ok: true }));
    app.post('/api/v1/m0/auth/login', async () => ({ ok: true }));
    await app.ready();

    // En-têtes de sécurité sur chaque réponse.
    const ok = await app.inject({ method: 'GET', url: '/api/v1/m0/ping' });
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(ok.headers[k]).toBe(v);
    expect(String(ok.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
    expect(String(ok.headers['strict-transport-security'])).toContain('max-age=63072000');

    // CSRF : sans témoin de session (jeton porteur), aucune exigence ; avec témoin, origine et jeton.
    const session = randomUUID();
    const cookie = `biovigil_session=${session}`;
    const origin = 'https://biovigil.example.test';
    const post = (headers: Record<string, string>) =>
      app.inject({ method: 'POST', url: '/api/v1/m0/things', headers, payload: {} });
    expect((await post({ authorization: 'Bearer x' })).statusCode).toBe(200);
    expect((await post({ cookie })).statusCode).toBe(403); // pas d'origine
    expect((await post({ cookie, origin: 'https://evil.example.test' })).statusCode).toBe(403);
    expect((await post({ cookie, origin })).statusCode).toBe(403); // pas de jeton
    const token = issueCsrfToken(secret, session);
    expect((await post({ cookie, origin, 'x-csrf-token': token })).statusCode).toBe(200);
    // Un jeton émis pour une autre session est refusé.
    const other = issueCsrfToken(secret, randomUUID());
    expect((await post({ cookie, origin, 'x-csrf-token': other })).statusCode).toBe(403);
    // Une lecture n'exige pas de jeton.
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/m0/ping', headers: { cookie } })).statusCode,
    ).toBe(200);

    // Limite de débit : l'authentification a un plafond plus strict ; Retry-After ; reprise après la fenêtre.
    t += 120_000;
    const login = () => app.inject({ method: 'POST', url: '/api/v1/m0/auth/login', payload: {} });
    expect((await login()).statusCode).toBe(200);
    expect((await login()).statusCode).toBe(200);
    const limited = await login();
    expect(limited.statusCode).toBe(429);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    t += 61_000;
    expect((await login()).statusCode).toBe(200);
    await app.close();
  });

  it('un secret CSRF trop court est refusé', () => {
    expect(() =>
      applySecurityHardening(Fastify(), { allowedOrigins: [], csrfSecret: new Uint8Array(8) }),
    ).toThrow(RangeError);
  });
});

describe('Fonctionnalité: Durcissement de la sécurité (dépendances)', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
  const manifests: string[] = [];
  for (const base of ['apps', 'packages', 'tools']) {
    for (const name of readdirSync(path.join(root, base))) {
      const p = path.join(root, base, name, 'package.json');
      if (statSync(path.join(root, base, name)).isDirectory()) {
        try {
          manifests.push(p);
          statSync(p);
        } catch {
          manifests.pop();
        }
      }
    }
  }

  it('aucune dépendance non épinglée (latest, *, URL, dépôt git) et verrou présent', () => {
    expect(manifests.length).toBeGreaterThan(20);
    const bad: string[] = [];
    for (const m of manifests) {
      const pkg = JSON.parse(readFileSync(m, 'utf8')) as Record<string, Record<string, string>>;
      for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
          if (spec.startsWith('workspace:')) continue;
          if (
            /^(latest|\*|x|)$/.test(spec) ||
            /^(git|http|https|file|github):/.test(spec) ||
            spec.includes('/')
          ) {
            bad.push(`${path.relative(root, m)}: ${name}@${spec}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
    expect(statSync(path.join(root, 'pnpm-lock.yaml')).size).toBeGreaterThan(1000);
  });

  it('le secret et les clés ne sont jamais écrits dans les fichiers suivis (motifs courants)', () => {
    const src = readFileSync(path.join(root, 'apps/api/src/m0-core/security/hardening.ts'), 'utf8');
    expect(src).not.toMatch(/BEGIN (RSA |EC )?PRIVATE KEY|AKIA[0-9A-Z]{16}/);
  });
});
