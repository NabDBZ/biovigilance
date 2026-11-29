// Démo D2 sur la pile réelle (INT-02) : l'API assemblée par `assembleApi` (même chemin que
// `main.ts`), base PostgreSQL jetable migrée + jeux synthétiques (`seed/synthetic`,
// `seed/synthetic-cross`), audit, bus à outbox, stockage WORM local, signatures réelles
// (`PrismaEsignService`, réauthentification chez l'émetteur OIDC de développement, MFA simulée),
// relais unique de l'outbox (comme le travailleur), consommateurs de M1 dans l'API, processeur des
// transmissions de M6, simulateur M6 (AS2 signé et chiffré, MDN, ACK AA).
// REQ-M1-002, REQ-M1-005, REQ-M1-037, REQ-M1-039, REQ-M6-008, REQ-M6-025.
// Aucune transmission réelle ; données 100 % synthétiques.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { UUID } from '@biovigil/contracts';
import { createEventsRuntime, type EventsRuntime } from '@biovigil/events';
import { generateTestIdentity } from '@biovigil/gateway';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { ESIGN_DECLARATION } from '@biovigil/esign';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devStubToken } from '../../../src/m0-core/context/authenticator.js';
import { assembleApi, type ApiRuntime } from '../../../src/m0-core/platform/bootstrap.js';
import { PrismaMeddraStore } from '../../../src/m1-icsr/meddra/prisma-store.js';
import { buildVersionData, parseLanguageSet } from '../../../src/m1-icsr/meddra/distribution.js';
import { syntheticMeddraZip } from '../../../src/m1-icsr/meddra/fixtures/synthetic.js';
import { readZip } from '../../../src/m1-icsr/meddra/zip.js';
import {
  FULL_DESCRIPTORS,
  criteriaAt,
  fullSections,
} from '../../../src/m1-icsr/test-support/cases.js';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { M1_MANIFEST } from '@biovigil/contracts/m1';
import { M6_MANIFEST } from '../../../src/m6-submissions/common/manifest.js';
import { M6_TOKENS } from '../../../src/m6-submissions/common/tokens.js';
import type { EnrollmentService } from '../../../src/m6-submissions/enrollments/enrollment.service.js';
import { m6SystemContext } from '../../../src/modules/m6.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../../../test/support/scratch-db.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(__dirname, '../../../../../packages/db');
const CLIENT = 'biovigil-api-d2';
const SECRET = 'secret-client-synthetique-d2';
const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
const ISSUER_PORT = 4100 + 300 + Math.floor(Math.random() * 600);

describe.skipIf(!hasDatabase || !REDIS_URL)('Démo D2 sur la pile réelle (assembleApi)', () => {
  let db: ScratchDb;
  let root: string;
  let issuer: DevOidcIssuer;
  let sim: M6Simulator;
  let runtime: ApiRuntime;
  let relay: EventsRuntime;
  let base = '';
  const users = new Map<string, { id: UUID; sub: string }>();

  async function seed(script: string) {
    await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), [script], {
      cwd: DB_PKG,
      env: { ...process.env, DATABASE_URL: db.url, NODE_ENV: 'test' },
    });
  }

  beforeAll(async () => {
    db = await createScratchDb('d2');
    await seed('seed/synthetic/index.ts');
    await seed('seed/synthetic-cross/index.ts');
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-d2-'));
    issuer = await new DevOidcIssuer({
      clientId: CLIENT,
      clientSecret: SECRET,
      port: ISSUER_PORT,
    }).start();
    // Comptes synthétiques reliés à l'émetteur de développement, déclaration de signature acceptée.
    for (const role of ['pv_specialist', 'medical_reviewer', 'pv_head', 'admin_system']) {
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
    // MedDRA fictif (19999xxx) chargé dans `meddra_*`.
    const data = buildVersionData(
      '29.1',
      parseLanguageSet('en', readZip(syntheticMeddraZip('29.1', 'en')), '29.1'),
      parseLanguageSet('fr', readZip(syntheticMeddraZip('29.1', 'fr')), '29.1'),
    ).data;
    await new PrismaMeddraStore(db.prisma).insertVersion(
      {} as never,
      {
        version: '29.1',
        languages: ['en', 'fr'],
        releasedAt: '2026-09-01' as never,
        loadedAt: new Date().toISOString() as never,
        filesSha256: [],
        active: false,
      },
      data,
    );
    // Bac à sable AS2 : identités de test de BioVigil et du simulateur.
    const biomed = generateTestIdentity('BIOMED-SYNTH');
    const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
    await writeFile(path.join(root, 'bv.cert.pem'), biomed.certPem);
    await writeFile(path.join(root, 'bv.key.pem'), biomed.keyPem);
    await writeFile(path.join(root, 'sim.cert.pem'), simId.certPem);
    sim = await startM6Simulator({ identity: simId, partnerCertPem: biomed.certPem, delayMs: 1 });
    sim.setScenario({ cvp: { ackCode: 'AA' } });
    const queue = `biovigil-d2-${randomBytes(4).toString('hex')}`;
    runtime = await assembleApi(
      {
        NODE_ENV: 'development',
        DATABASE_URL: db.url,
        REDIS_URL,
        EVENTS_QUEUE_NAME: queue,
        OIDC_MODE: 'dev-stub',
        DEV_OIDC_ISSUER_URL: issuer.issuer,
        OIDC_CLIENT_ID: CLIENT,
        OIDC_CLIENT_SECRET: SECRET,
        OIDC_REDIRECT_URI: 'http://127.0.0.1:4000/api/v1/m0/auth/callback',
        WEB_BASE_URL: 'http://localhost:3000',
        PII_LOCAL_KEKS: `kek-d2:${randomBytes(32).toString('base64')}`,
        PII_LOCAL_KEK_CURRENT: 'kek-d2',
        PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
        STORAGE_DRIVER: 'local',
        STORAGE_BUCKET: 'biovigil-d2',
        STORAGE_LOCAL_ROOT: root,
        STORAGE_LOCAL_SIGNING_KEY: randomBytes(32).toString('hex'),
        HC_CV_FORMAT: 'R3',
        HC_CV_SENDER_ID: 'BIOMED-SYNTH',
        HC_CV_RECEIVER_ID: 'HC-CVP-SIM',
        M6_SANDBOX_CVP_URL: sim.cvpUrl,
        M6_SANDBOX_AS2_CERT: path.join(root, 'bv.cert.pem'),
        M6_SANDBOX_AS2_KEY: path.join(root, 'bv.key.pem'),
        M6_SANDBOX_PARTNER_CERT: path.join(root, 'sim.cert.pem'),
        M6_DISPATCH_EVERY_MS: '300',
      },
      { logger: { log: () => undefined, warn: () => undefined } },
    );
    await runtime.app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(runtime.app.getHttpServer().address() as AddressInfo).port}`;
    sim.setInboundUrl(`${base}/api/v1/m6/inbound/as2`);
    await runtime.app.get<EnrollmentService>(M6_TOKENS.enrollments).seedDefaults(m6SystemContext());
    // Relais unique de l'outbox (rôle du travailleur) : files par module consommateur.
    relay = createEventsRuntime({
      prisma: db.prisma,
      manifests: [M0_MANIFEST, M1_MANIFEST, M6_MANIFEST],
      redisUrl: REDIS_URL!,
      queueName: queue,
      routeByModule: true,
      consumeModules: [],
      pollIntervalMs: 100,
    });
    relay.start();
  }, 240_000);

  afterAll(async () => {
    await relay?.close();
    await runtime?.close();
    await sim?.close();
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
    // Diagnostic (codes et clés seulement, jamais de PII) : `DEBUG_D2=1`.
    if (res.status >= 400 && process.env.DEBUG_D2) console.error('D2', url, JSON.stringify(json));
    return { status: res.status, body: json };
  }

  /** Défi → réauthentification chez l'IdP (MFA simulée) → preuve `EsignProof`. */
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

  async function waitFor<T>(fn: () => Promise<T | undefined>, ms = 30_000): Promise<T> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = await fn();
      if (v !== undefined) return v;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('condition non atteinte');
  }

  it('@REQ-M1-002 @REQ-M1-005 @REQ-M1-037 @REQ-M1-039 @REQ-M6-008 @REQ-M6-025 Scénario: D2 de bout en bout sur la pile réelle', async () => {
    const awareAt = new Date(Date.now() - 3_600_000).toISOString();
    // 1. Formulaire d'EI.
    const form = await call<{ id: string; intakeNumber: string }>(
      'pv_specialist',
      'post',
      '/api/v1/m1/intakes/internal-form',
      {
        awareAt,
        reporter: { isSelf: false, qualification: 'physician', name: 'SYNTHCANARY Dre' },
        patient: { initials: 'SY', sex: 'female', age: '54 ans' },
        products: [{ name: 'SYNTH Bio-Oxycodone' }],
        event: { description: 'SYNTH somnolence, hospitalisation' },
      },
    );
    expect(form.status).toBe(201);
    // 2. Validité et jour 0.
    const v = await call<{ status: string }>(
      'pv_specialist',
      'post',
      `/api/v1/m1/intakes/${form.body.id}/validity`,
      {
        criteria: criteriaAt(awareAt),
        descriptors: FULL_DESCRIPTORS,
      },
    );
    expect(v.body).toMatchObject({ status: 'valid' });
    // 3. Cas.
    const created = await call<{ caseId: UUID; caseNumber: string }>(
      'pv_specialist',
      'post',
      `/api/v1/m1/intakes/${form.body.id}/link`,
      { mode: 'new_case', meddraVersion: '29.1' },
    );
    expect(created.status).toBe(201);
    const caseId = created.body.caseId;
    // 4. Codage MedDRA (fichiers fictifs).
    const hits = await call<{ lltCode: number; ptCode: number; primarySocCode: number }[]>(
      'pv_specialist',
      'get',
      '/api/v1/m1/meddra/search?q=Drowsiness&version=29.1',
    );
    const term = {
      meddraVersion: '29.1',
      lltCode: hits.body[0]!.lltCode,
      ptCode: hits.body[0]!.ptCode,
      primarySocCode: hits.body[0]!.primarySocCode,
    };
    const sections = fullSections();
    sections.reactions = [
      {
        seq: 1,
        verbatim: 'SYNTH somnolence importante',
        verbatimLanguage: 'fre',
        term,
        seriousHospital: true,
        seriousnessSource: 'reporter',
        country: 'CA',
      },
    ];
    // Produit hors référentiel (aucun produit réel) ; indication codée.
    sections.products = [
      {
        seq: 1,
        role: 'suspect',
        isBiomedProduct: true,
        nameAsReported: 'SYNTH Bio-Oxycodone',
        substances: [{ name: 'oxycodone' }],
        dosages: [{ batchLot: 'SYNTH-LOT-01' }],
        indications: [{ term }],
      },
    ];
    sections.narrative = {
      narrativeEn: 'SYNTH narrative: a synthetic adult patient was hospitalised for somnolence.',
      narrativeFr: 'SYNTH récit : une patiente synthétique a été hospitalisée pour somnolence.',
    };
    expect(
      (await call('pv_specialist', 'patch', `/api/v1/m1/cases/${caseId}/versions/1`, { sections }))
        .status,
    ).toBe(200);
    for (const to of ['coding', 'triage']) {
      expect(
        (
          await call('pv_specialist', 'post', `/api/v1/m1/cases/${caseId}/versions/1/transition`, {
            to,
          })
        ).status,
      ).toBe(200);
    }
    // 5-6. Triage « grave » et échéance de 15 jours.
    const triage = await call(
      'medical_reviewer',
      'post',
      `/api/v1/m1/cases/${caseId}/versions/1/triage`,
      {
        reactionSeriousness: [
          {
            reactionSeq: 1,
            seriousDeath: false,
            seriousLifeThreat: false,
            seriousHospital: true,
            seriousDisability: false,
            seriousCongenital: false,
            seriousOtherMedical: false,
            seriousnessSource: 'reporter',
          },
        ],
        expectedness: [],
        occurrenceCountry: 'CA',
        isDomestic: true,
        sourceNature: 'unsolicited',
        specialSituations: [],
      },
    );
    expect(triage.status).toBe(200);
    const afterTriage = await call<{ nearestDeadline: { rule: string } }>(
      'medical_reviewer',
      'get',
      `/api/v1/m1/cases/${caseId}`,
    );
    expect(afterTriage.body.nearestDeadline.rule).toBe('M1_HC_SERIOUS_DOMESTIC_ADR_15D');
    // 7. Revue et approbation signées (réauthentification OIDC fraîche).
    expect(
      (
        await call('medical_reviewer', 'post', `/api/v1/m1/cases/${caseId}/versions/1/transition`, {
          to: 'medical_review',
        })
      ).status,
    ).toBe(200);
    for (const [role, meaning] of [
      ['medical_reviewer', 'reviewed'],
      ['pv_head', 'approved'],
    ] as const) {
      const ch = await call<{ reauthUrl: string }>(
        role,
        'post',
        `/api/v1/m1/cases/${caseId}/versions/1/sign-challenge`,
        { meaning },
      );
      expect(ch.status).toBe(201);
      const signed = await call(role, 'post', `/api/v1/m1/cases/${caseId}/versions/1/sign`, {
        meaning,
        esign: await proof(role, ch.body),
      });
      expect(signed.status).toBe(200);
    }
    // 8. XML E2B valide.
    const msg = await call<{ id: UUID; status: string; batchNumber: string }>(
      'pv_specialist',
      'post',
      `/api/v1/m1/cases/${caseId}/versions/1/messages`,
      { destination: 'HC_CV' },
    );
    expect(msg.status).toBe(201);
    expect(msg.body.status).toBe('valid');
    // 9-10. Signature `submitted` → POST /m6/submissions → canal CVP du simulateur.
    const ch = await call<{ reauthUrl: string }>(
      'pv_head',
      'post',
      `/api/v1/m1/messages/${msg.body.id}/sign-challenge`,
    );
    expect(ch.status).toBe(201);
    const submitted = await call<{ submissionId: UUID }>(
      'pv_head',
      'post',
      `/api/v1/m1/messages/${msg.body.id}/submit`,
      {
        esign: await proof('pv_head', ch.body),
      },
    );
    expect(submitted.status).toBe(200);
    // 11-12. ACK AA → abonnements de M1 (file `m1`) → échéance `met` à la réception officielle.
    const final = await waitFor(async () => {
      const m = await call<{ status: string }>(
        'pv_head',
        'get',
        `/api/v1/m1/messages/${msg.body.id}`,
      );
      return m.body.status === 'ack_accepted' ? m.body : undefined;
    });
    expect(final.status).toBe('ack_accepted');
    expect(sim.received.at(-1)!.payload.toString('utf8')).toContain(msg.body.batchNumber);
    const c = await call<{
      case: { status: string };
      deadlines: { rule: string; status: string; metAt?: string }[];
    }>('pv_head', 'get', `/api/v1/m1/cases/${caseId}`);
    expect(c.body.case.status).toBe('acknowledged');
    const d = c.body.deadlines.find((x) => x.rule === 'M1_HC_SERIOUS_DOMESTIC_ADR_15D')!;
    expect(d.status).toBe('met');
    // INT-03 : metAt = réception officielle portée par la Submission (ACK de Canada Vigilance).
    const submission = await db.prisma.submission.findUniqueOrThrow({
      where: { id: submitted.body.submissionId },
    });
    expect(submission.status).toBe('acknowledged');
    expect(submission.hcOfficialReceiptAt?.toISOString()).toBe(new Date(d.metAt!).toISOString());
    // Piste d'audit chaînée : écritures de M1 et de M6 enregistrées.
    expect(
      await db.prisma.auditEvent.count({ where: { entityType: { startsWith: 'icsr_' } } }),
    ).toBeGreaterThan(10);
  }, 240_000);
});
