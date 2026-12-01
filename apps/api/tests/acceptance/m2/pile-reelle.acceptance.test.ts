// M2 sur la pile réelle : l'API assemblée par `assembleApi` (même chemin que `main.ts`), base
// PostgreSQL jetable migrée + jeu synthétique, audit, bus à outbox, stockage WORM local,
// signatures réelles (`PrismaEsignService`, réauthentification chez l'émetteur OIDC de
// développement, MFA simulée). Vérifie le montage complet de M2 (jetons globaux du socle, règles
// de signature des instantanés de M2, dépôt `m2_*`).
// Données 100 % synthétiques.
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { UUID } from '@biovigil/contracts';
import { ESIGN_DECLARATION } from '@biovigil/esign';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devStubToken } from '../../../src/m0-core/context/authenticator.js';
import { assembleApi, type ApiRuntime } from '../../../src/m0-core/platform/bootstrap.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../../../test/support/scratch-db.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(__dirname, '../../../../../packages/db');
const CLIENT = 'biovigil-api-m2';
const SECRET = 'secret-client-synthetique-m2';
const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
const ISSUER_PORT = 4100 + 300 + Math.floor(Math.random() * 600);

describe.skipIf(!hasDatabase || !REDIS_URL)('M2 sur la pile réelle (assembleApi)', () => {
  let db: ScratchDb;
  let root: string;
  let issuer: DevOidcIssuer;
  let runtime: ApiRuntime;
  let base = '';
  let substanceId = '';
  const users = new Map<string, { id: UUID; sub: string }>();

  beforeAll(async () => {
    db = await createScratchDb('m2real');
    await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), ['seed/synthetic/index.ts'], {
      cwd: DB_PKG,
      env: { ...process.env, DATABASE_URL: db.url, NODE_ENV: 'test' },
    });
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-m2-'));
    issuer = await new DevOidcIssuer({
      clientId: CLIENT,
      clientSecret: SECRET,
      port: ISSUER_PORT,
    }).start();
    for (const role of ['pv_specialist', 'medical_reviewer', 'pv_head']) {
      const u = await db.prisma.user.findFirstOrThrow({
        where: { oidcSubject: `synthetic-${role}` },
      });
      await db.prisma.user.update({
        where: { id: u.id },
        data: {
          oidcIssuer: issuer.issuer,
          esignDeclarationVersion: ESIGN_DECLARATION.version,
          esignDeclarationAcceptedAt: new Date(),
        },
      });
      users.set(role, { id: u.id as UUID, sub: u.oidcSubject });
    }
    substanceId = (await db.prisma.substance.findFirstOrThrow()).id;
    runtime = await assembleApi(
      {
        NODE_ENV: 'development',
        DATABASE_URL: db.url,
        REDIS_URL,
        EVENTS_QUEUE_NAME: `biovigil-m2-${randomBytes(4).toString('hex')}`,
        OIDC_MODE: 'dev-stub',
        DEV_OIDC_ISSUER_URL: issuer.issuer,
        OIDC_CLIENT_ID: CLIENT,
        OIDC_CLIENT_SECRET: SECRET,
        OIDC_REDIRECT_URI: 'http://127.0.0.1:4000/api/v1/m0/auth/callback',
        WEB_BASE_URL: 'http://localhost:3000',
        PII_LOCAL_KEKS: `kek-m2:${randomBytes(32).toString('base64')}`,
        PII_LOCAL_KEK_CURRENT: 'kek-m2',
        PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
        STORAGE_DRIVER: 'local',
        STORAGE_BUCKET: 'biovigil-m2',
        STORAGE_LOCAL_ROOT: root,
        STORAGE_LOCAL_SIGNING_KEY: randomBytes(32).toString('hex'),
        M6_DISPATCH_EVERY_MS: '0',
      },
      { logger: { log: () => undefined, warn: () => undefined } },
    );
    await runtime.app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(runtime.app.getHttpServer().address() as AddressInfo).port}`;
  }, 240_000);

  afterAll(async () => {
    await runtime?.close();
    await issuer?.stop();
    await db?.drop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function call<T = Record<string, unknown>>(
    role: string,
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const u = users.get(role);
    if (!u) throw new Error(role);
    const res = await fetch(`${base}${url}`, {
      method: method.toUpperCase(),
      headers: {
        authorization: `Bearer ${devStubToken({ sub: u.id, roles: [role, 'employee'] as never })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as T;
    if (res.status >= 400 && process.env.DEBUG_M2) console.error('M2', url, JSON.stringify(json));
    return { status: res.status, body: json };
  }

  async function proof(role: string, challenge: { reauthUrl?: string }) {
    issuer.nextLogin({ sub: users.get(role)?.sub ?? '' });
    const back = await issuer.authorize(challenge.reauthUrl ?? '');
    const done = await call<{ challengeId: string; idToken: string }>(
      role,
      'post',
      '/api/v1/m0/esign/reauth/complete',
      { state: back.searchParams.get('state'), code: back.searchParams.get('code') },
    );
    expect(done.status).toBe(200);
    return { challengeId: done.body.challengeId, idToken: done.body.idToken };
  }

  it('@REQ-M2-015 @REQ-M2-016 Scénario: Signal validé par un PSQ avec une signature réelle, réunion et ordre du jour', async () => {
    const created = await call<{ id: string; number: string; status: string }>(
      'pv_specialist',
      'post',
      '/api/v1/m2/signals',
      {
        substanceId,
        presentationIds: [],
        title: 'SYNTH : somnolence inhabituelle',
        meddraPtCode: 19999001,
        meddraVersion: '29.1',
        sourceType: 'aggregate_detection',
        sourceRefs: [],
        emergingIssue: false,
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.number).toMatch(/^BIO-SIG-\d{4}-\d{4}$/);
    const id = created.body.id;
    const ch = await call<{ challengeId: string; reauthUrl?: string }>(
      'medical_reviewer',
      'post',
      `/api/v1/m2/signals/${id}/sign-challenge`,
      { meaning: 'reviewed' },
    );
    expect(ch.status).toBe(201);
    const validated = await call<{ status: string; validationSignatureId: string }>(
      'medical_reviewer',
      'post',
      `/api/v1/m2/signals/${id}/validate`,
      {
        validated: true,
        rationale: 'SYNTH : preuve suffisante.',
        priority: 'high',
        esign: await proof('medical_reviewer', ch.body),
      },
    );
    expect(validated.body.status).toBe('validated');
    expect(validated.body.validationSignatureId).toBeTruthy();
    const agenda = await call<{ items: { signalId: string }[] }>(
      'pv_head',
      'get',
      '/api/v1/m2/safety-meetings/agenda',
    );
    expect(agenda.status).toBe(200);
    expect(agenda.body.items.map((i) => i.signalId)).toContain(id);
    const meeting = await call('pv_head', 'post', '/api/v1/m2/safety-meetings', {
      heldAt: new Date(Date.now() - 60_000).toISOString(),
      attendeeIds: [users.get('pv_head')?.id],
      signalIds: [id],
    });
    expect(meeting.status).toBe(201);
    const rows = await db.prisma.m2SafetyMeeting.count();
    expect(rows).toBe(1);
  });

  it('Scénario: Tâche de fond réservée au compte de service', async () => {
    const r = await call('pv_head', 'post', '/api/v1/m2/jobs/asr_tick/run');
    expect(r.status).toBe(403);
  });
});
