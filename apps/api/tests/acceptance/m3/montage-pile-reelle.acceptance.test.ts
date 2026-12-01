// Montage réel de M3 (demande 2026-11-29-m3-montage-api) : l'API assemblée par `assembleApi`
// (même chemin que `main.ts`), base PostgreSQL jetable migrée + jeux synthétiques, signatures
// réelles (réauthentification chez l'émetteur OIDC de développement, MFA simulée), trace des
// recherches PostgreSQL, échéances de M0 (variante de fréquence), filigrane `pdf-lib`, passe
// quotidienne consommée par l'API dans la file BullMQ `m3-literature`.
// REQ-M3-001, REQ-M3-013, REQ-M3-019, REQ-M3-023.
// Aucune donnée réelle ; aucun appel réseau (PubMed désactivé).
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { UUID } from '@biovigil/contracts';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { ESIGN_DECLARATION } from '@biovigil/esign';
import { Queue, QueueEvents } from 'bullmq';
import { connectionFromUrl } from '@biovigil/events';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devStubToken } from '../../../src/m0-core/context/authenticator.js';
import { assembleApi, type ApiRuntime } from '../../../src/m0-core/platform/bootstrap.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../../../test/support/scratch-db.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(__dirname, '../../../../../packages/db');
const CLIENT = 'biovigil-api-m3';
const SECRET = 'secret-client-synthetique-m3';
const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
/** Sources amorcées de M3 (mêmes identifiants que `packages/db/seed/m3`). */
const M3_SEED_SOURCES = [
  {
    id: '019ad300-0000-7000-8000-000000000001',
    code: 'pubmed',
    name: 'PubMed',
    accessMode: 'api',
    importFormats: ['pubmed_xml'],
    reviewEveryDays: null,
    indexedInPubmed: null,
  },
  {
    id: '019ad300-0000-7000-8000-000000000002',
    code: 'embase',
    name: 'Embase',
    accessMode: 'manual_import',
    importFormats: ['ris', 'csv', 'embase_xml'],
    reviewEveryDays: null,
    indexedInPubmed: null,
  },
  {
    id: '019ad300-0000-7000-8000-000000000010',
    code: 'local_journal',
    name: 'Québec Pharmacie',
    accessMode: 'manual_review',
    importFormats: [],
    reviewEveryDays: 30,
    indexedInPubmed: null,
  },
] as const;
const ISSUER_PORT = 4100 + 300 + Math.floor(Math.random() * 600);

describe.skipIf(!hasDatabase || !REDIS_URL)('M3 monté sur la pile réelle (assembleApi)', () => {
  let db: ScratchDb;
  let root: string;
  let issuer: DevOidcIssuer;
  let runtime: ApiRuntime;
  let base = '';
  let substanceId = '';
  let pubmedId = '';
  let embaseId = '';
  const users = new Map<string, { id: UUID; sub: string }>();
  const prefix = `bv-m3-${randomBytes(4).toString('hex')}`;

  async function seed(script: string) {
    await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), [script], {
      cwd: DB_PKG,
      env: { ...process.env, DATABASE_URL: db.url, NODE_ENV: 'test' },
    });
  }

  beforeAll(async () => {
    db = await createScratchDb('m3mount');
    await seed('seed/synthetic/index.ts');
    await seed('seed/synthetic-cross/index.ts');
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-m3-'));
    issuer = await new DevOidcIssuer({
      clientId: CLIENT,
      clientSecret: SECRET,
      port: ISSUER_PORT,
    }).start();
    for (const role of ['pv_specialist', 'pv_head']) {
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
    substanceId = (await db.prisma.substance.findFirstOrThrow({ select: { id: true } })).id;
    // Nœud du plan de classement des documents de M3 (configuration de Biomed, synthétique ici).
    // Créé aussi par `seed/synthetic-cross` (INT-FINAL) : upsert.
    await db.prisma.classificationNode.upsert({
      where: { code: 'PV-M3-LITERATURE' },
      update: {},
      create: {
        code: 'PV-M3-LITERATURE',
        titleFr: 'Veille bibliographique (synthétique)',
        titleEn: 'Literature surveillance (synthetic)',
        defaultRetentionClass: 'PV_RECORDS_25Y',
        defaultConfidentiality: 'confidential',
      },
    });
    // Sources amorcées de M3 (`packages/db/seed/m3`).
    for (const src of M3_SEED_SOURCES) {
      await db.prisma.$executeRawUnsafe(
        `INSERT INTO m3_lit_source (id, code, name, access_mode, import_formats, review_every_days, indexed_in_pubmed, active, updated_at)
         VALUES ($1::uuid, $2::"M3SourceCode", $3, $4::"M3AccessMode", $5::text[], $6, $7, true, now())
         ON CONFLICT (id) DO NOTHING`,
        src.id,
        src.code,
        src.name,
        src.accessMode,
        [...src.importFormats],
        src.reviewEveryDays,
        src.indexedInPubmed,
      );
    }
    const sources = await db.prisma.$queryRawUnsafe<{ id: string; code: string }[]>(
      'SELECT id::text, code FROM m3_lit_source',
    );
    pubmedId = sources.find((s) => s.code === 'pubmed')!.id;
    embaseId = sources.find((s) => s.code === 'embase')!.id;
    runtime = await assembleApi(
      {
        NODE_ENV: 'development',
        DATABASE_URL: db.url,
        REDIS_URL,
        EVENTS_QUEUE_NAME: `${prefix}-events`,
        M3_DAILY_QUEUE_NAME: `${prefix}-daily`,
        OIDC_MODE: 'dev-stub',
        DEV_OIDC_ISSUER_URL: issuer.issuer,
        OIDC_CLIENT_ID: CLIENT,
        OIDC_CLIENT_SECRET: SECRET,
        OIDC_REDIRECT_URI: 'http://127.0.0.1:4000/api/v1/m0/auth/callback',
        WEB_BASE_URL: 'http://localhost:3000',
        PII_LOCAL_KEKS: `kek-m3:${randomBytes(32).toString('base64')}`,
        PII_LOCAL_KEK_CURRENT: 'kek-m3',
        PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
        STORAGE_DRIVER: 'local',
        STORAGE_BUCKET: 'biovigil-m3',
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
    const u = users.get(role)!;
    const res = await fetch(`${base}${url}`, {
      method: method.toUpperCase(),
      headers: {
        authorization: `Bearer ${devStubToken({ sub: u.id, roles: [role, 'employee'] as never })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as T;
    if (res.status >= 400 && process.env.DEBUG_M3) console.error('M3', url, JSON.stringify(json));
    return { status: res.status, body: json };
  }

  async function proof(role: string, challenge: { reauthUrl?: string }) {
    issuer.nextLogin({ sub: users.get(role)!.sub });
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

  it('@REQ-M3-001 @REQ-M3-019 Scénario: stratégie approuvée par signature réelle, routes de M3 montées', async () => {
    const created = await call<{ id: string; frequencyDays: number }>(
      'pv_specialist',
      'post',
      '/api/v1/m3/strategies',
      { substanceId },
    );
    expect(created.status).toBe(201);
    expect(created.body.frequencyDays).toBe(7);
    const id = created.body.id;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(
      new Date(),
    );
    const patched = await call('pv_specialist', 'patch', `/api/v1/m3/strategies/${id}`, {
      frequencyDays: 10,
      relevanceCriteria: 'SYNTH critères',
      effectiveFrom: today,
    });
    expect(patched.status).toBe(200);
    await call('pv_specialist', 'put', `/api/v1/m3/strategies/${id}/terms`, [
      { category: 'inn', value: 'synthine' },
      { category: 'indexed_term', value: 'Synthine[MeSH]' },
      { category: 'brand_name', value: 'Bio-Synthine' },
      { category: 'drug_class', value: 'Synthetics' },
    ]);
    await call('pv_specialist', 'put', `/api/v1/m3/strategies/${id}/queries`, [
      { sourceId: pubmedId, queryText: 'synthine[tiab]' },
      { sourceId: embaseId, queryText: "'synthine'/exp" },
    ]);
    const submitted = await call<{ status: string }>(
      'pv_specialist',
      'post',
      `/api/v1/m3/strategies/${id}/submit`,
    );
    expect(submitted.body.status).toBe('in_review');
    const challenge = await call<{ reauthUrl: string }>(
      'pv_head',
      'post',
      `/api/v1/m3/strategies/${id}/sign-challenge`,
    );
    expect(challenge.status).toBe(200);
    const approved = await call<{ status: string }>(
      'pv_head',
      'post',
      `/api/v1/m3/strategies/${id}/approve`,
      { esign: await proof('pv_head', challenge.body) },
    );
    expect(approved.status).toBe(200);
    expect(['approved', 'active']).toContain(approved.body.status);
    // Signature réelle liée à l'instantané de la stratégie ; document TPL-M3-STRATEGY publié dans M0.
    const sigs = await db.prisma.signature.count();
    expect(sigs).toBeGreaterThanOrEqual(1);
    const docs = await db.prisma.document.count({ where: { module: 'm3' } });
    expect(docs).toBeGreaterThanOrEqual(1);

    // Routes de lecture ajoutées à M3_ROUTES (demande §4).
    for (const url of ['/api/v1/m3/dashboard', '/api/v1/m3/local-sources', '/api/v1/m3/outcomes']) {
      const r = await call('pv_head', 'get', url);
      expect([url, r.status]).toEqual([url, 200]);
    }
    const openapi = await fetch(`${base}/api/v1/openapi.json`).then((r) => r.json());
    const paths = Object.keys((openapi as { paths: Record<string, unknown> }).paths);
    expect(paths).toContain('/api/v1/m3/outcomes/{id}/sign-challenge');
  }, 120_000);

  it('@REQ-M3-001 Scénario: la passe quotidienne est consommée par l’API (file m3-literature)', async () => {
    const connection = connectionFromUrl(REDIS_URL!);
    const queue = new Queue(`${prefix}-daily`, { connection });
    const events = new QueueEvents(`${prefix}-daily`, { connection });
    try {
      await events.waitUntilReady();
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(
        new Date(),
      );
      // Fréquence 10 j (variante `days_10`) : la première fenêtre est due à effectiveFrom − 1 + 10.
      const due = new Date(Date.parse(`${today}T12:00:00Z`) + 9 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const job = await queue.add('daily', { runDate: due });
      const out = (await job.waitUntilFinished(events, 60_000)) as {
        runDate: string;
        activated: number;
        runs: number;
      };
      if (process.env.DEBUG_M3) console.error('M3 daily', JSON.stringify(out));
      expect(out.runDate).toBe(due);
      expect(out.runs).toBeGreaterThanOrEqual(1);
      // Exécutions planifiées par la passe (PubMed désactivé : échec consigné, import Embase dû).
      const runs = await db.prisma.$queryRawUnsafe<{ n: bigint }[]>(
        'SELECT count(*)::bigint AS n FROM m3_lit_run',
      );
      expect(Number(runs[0]!.n)).toBeGreaterThanOrEqual(1);
    } finally {
      await events.close();
      await queue.close();
    }
  }, 120_000);
});
