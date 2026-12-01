// INT-03 — démonstrations D3 et D4 sur la pile réelle (modèle : D2, `m1/d2-pile-reelle`) : API
// assemblée par `assembleApi` (même chemin que `main.ts`), base PostgreSQL jetable migrée + jeux
// synthétiques (`seed/synthetic`, `seed/synthetic-cross` : licence RSD, nœud de classement et
// compte de service `svc_m4_supply`), audit, bus à outbox, stockage WORM local, signatures réelles
// (`PrismaEsignService`, réauthentification chez l'émetteur OIDC de développement, MFA simulée),
// relais unique de l'outbox (rôle du travailleur), consommateurs de M4 dans l'API, M4 → M6 en
// processus par le compte de service (INT-02), M6 en mode paquet (assemblage, signature
// `submitted`, mise en file, envoi manuel consigné) ; M4 marque ses échéances `met` (INT-03).
// D5 : RSA compilé par M2 depuis l'API agrégée de M1 (HTTP, `M2_M1_BASE_URL`, compte
// `svc_m2_safety`) et la synthèse de M3, signé par l'auteur puis les PSQ, `final` à la signature
// du PDF/A (consommateur `m2.document_status`) ; voir `docs/demos/D3-D5/README.md`.
// Aucune transmission réelle ; données 100 % synthétiques.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { CORE_SERVICE_TOKENS, type UUID } from '@biovigil/contracts';
import { createEventsRuntime, type EventsRuntime } from '@biovigil/events';
import { DevOidcIssuer } from '@biovigil/identity/oidc';
import { ESIGN_DECLARATION, type SigningRuleRegistry } from '@biovigil/esign';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devStubToken } from '../../../src/m0-core/context/authenticator.js';
import { assembleApi, type ApiRuntime } from '../../../src/m0-core/platform/bootstrap.js';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { M4_MANIFEST } from '../../../src/m4-recalls/common/manifest.js';
import { canonicalJson, sha256Hex } from '../../../src/m4-recalls/common/platform.js';
import { FULL_ANNEX_A } from '../../../src/m4-recalls/test-support/fixtures.js';
import { M6_MANIFEST } from '../../../src/m6-submissions/common/manifest.js';
import { M1_MANIFEST } from '@biovigil/contracts/m1';
import { M2_MANIFEST } from '@biovigil/contracts/m2';
import { buildVersionData, parseLanguageSet } from '../../../src/m1-icsr/meddra/distribution.js';
import { syntheticMeddraZip } from '../../../src/m1-icsr/meddra/fixtures/synthetic.js';
import { PrismaMeddraStore } from '../../../src/m1-icsr/meddra/prisma-store.js';
import { readZip } from '../../../src/m1-icsr/meddra/zip.js';
import { M6_TOKENS } from '../../../src/m6-submissions/common/tokens.js';
import type { EnrollmentService } from '../../../src/m6-submissions/enrollments/enrollment.service.js';
import { m6SystemContext } from '../../../src/modules/m6.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../../../test/support/scratch-db.js';

const run = promisify(execFile);
const DB_PKG = path.resolve(__dirname, '../../../../../packages/db');
const CLIENT = 'biovigil-api-d3';
const SECRET = 'secret-client-synthetique-d3';
const REDIS_URL = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
const ISSUER_PORT = 4100 + 300 + Math.floor(Math.random() * 600);
/** Licence RSD et nœud de classement du jeu `seed/synthetic-cross`. */
const FACILITY_LICENCE = '019acb00-0000-7000-9000-0000000a4f01';
const CLASSIFICATION = 'QA-M4-SUPPLY';
/** DIN fictif du jeu synthétique (Bio-Méthylphénidate ER 36 mg). */
const DIN = '99000001';
const ROLES = [
  'qa',
  'regulatory_affairs',
  'qp_rsd',
  'pv_specialist',
  'pv_head',
  'medical_reviewer',
] as const;
/** Port fixe de l'API : M2 lit l'API agrégée de M1 servie par la même API (`M2_M1_BASE_URL`). */
const API_PORT = ISSUER_PORT + 1;

describe.skipIf(!hasDatabase || !REDIS_URL)('INT-03 — D3, D4 et D5 sur la pile réelle', () => {
  let db: ScratchDb;
  let root: string;
  let issuer: DevOidcIssuer;
  let runtime: ApiRuntime;
  let relay: EventsRuntime;
  let base = '';
  let m2ServiceToken = '';
  const users = new Map<string, { id: UUID; sub: string }>();

  async function seed(script: string) {
    await run(path.join(DB_PKG, 'node_modules/.bin/tsx'), [script], {
      cwd: DB_PKG,
      env: { ...process.env, DATABASE_URL: db.url, NODE_ENV: 'test' },
    });
  }

  beforeAll(async () => {
    db = await createScratchDb('d3d5');
    await seed('seed/synthetic/index.ts');
    await seed('seed/synthetic-cross/index.ts');
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-d3-'));
    issuer = await new DevOidcIssuer({
      clientId: CLIENT,
      clientSecret: SECRET,
      port: ISSUER_PORT,
    }).start();
    for (const role of ROLES) {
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
    // Compte de service de M2 (`m1.aggregate.read`) : jeton du bouchon de développement.
    const svcM2 = await db.prisma.user.findFirstOrThrow({
      where: { isServiceAccount: true, roleAssignments: { some: { roleCode: 'svc_m2_safety' } } },
    });
    const svcRole = await db.prisma.role.findUniqueOrThrow({ where: { code: 'svc_m2_safety' } });
    m2ServiceToken = devStubToken({
      sub: svcM2.id,
      kind: 'service',
      permissions: svcRole.permissions.slice(0, 50) as never,
    });
    const queue = `biovigil-d3-${randomBytes(4).toString('hex')}`;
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
        PII_LOCAL_KEKS: `kek-d3:${randomBytes(32).toString('base64')}`,
        PII_LOCAL_KEK_CURRENT: 'kek-d3',
        PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
        STORAGE_DRIVER: 'local',
        STORAGE_BUCKET: 'biovigil-d3',
        STORAGE_LOCAL_ROOT: root,
        STORAGE_LOCAL_SIGNING_KEY: randomBytes(32).toString('hex'),
        M4_DEFAULT_FACILITY_LICENCE_ID: FACILITY_LICENCE,
        M6_DISPATCH_EVERY_MS: '300',
        // D5 : rendu PDF/A (LibreOffice) de la version approuvée, puis `signed`.
        PDF_RENDERER: 'libreoffice',
        // D5 : API agrégée de M1 servie à M2 par la même API (compte `svc_m2_safety`).
        M2_M1_BASE_URL: `http://127.0.0.1:${API_PORT}`,
        M2_SERVICE_TOKEN: m2ServiceToken,
      },
      process.env.DEBUG_D3 ? {} : { logger: { log: () => undefined, warn: () => undefined } },
    );
    await runtime.app.listen({ port: API_PORT, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(runtime.app.getHttpServer().address() as AddressInfo).port}`;
    await runtime.app.get<EnrollmentService>(M6_TOKENS.enrollments).seedDefaults(m6SystemContext());
    // Écart M6 (montage `modules/m6.ts`) : la règle de signature `submitted` du paquet n'est pas
    // déclarée à `@biovigil/esign` (aucun parcours en mode paquet sur la pile réelle avant D3).
    // Le banc la déclare comme le ferait M6 ; demande `2026-11-29-m6-regle-signature-paquet`.
    const esign = runtime.app.get<{ rules?: SigningRuleRegistry }>(CORE_SERVICE_TOKENS.esign, {
      strict: false,
    });
    if (esign.rules && !esign.rules.snapshotRule('m6', 'submission_package', 'submitted')) {
      esign.rules.registerSnapshotRule({
        entityModule: 'm6',
        entityType: 'submission_package',
        meaning: 'submitted',
        permission: 'm6.package.sign',
      });
    }
    relay = createEventsRuntime({
      prisma: db.prisma,
      manifests: [M0_MANIFEST, M1_MANIFEST, M2_MANIFEST, M4_MANIFEST, M6_MANIFEST],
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
    await issuer?.stop();
    await db?.drop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  const auth = (role: string) =>
    `Bearer ${devStubToken({ sub: users.get(role)!.id, roles: [role, 'employee'] as never })}`;

  async function call<T = Record<string, unknown>>(
    role: string,
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const res = await fetch(`${base}${url}`, {
      method: method.toUpperCase(),
      headers: {
        authorization: auth(role),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as T;
    // Diagnostic (codes et clés seulement, jamais de PII) : `DEBUG_D3=1`.
    if (res.status >= 400 && process.env.DEBUG_D3) console.error('D3', url, JSON.stringify(json));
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

  /** Téléverse un fichier (multipart, `POST /api/v1/m0/files`). */
  async function upload(role: string, name: string, text: string, mime: string) {
    const form = new FormData();
    form.append('file', new Blob([text], { type: mime }), name);
    const res = await fetch(`${base}/api/v1/m0/files`, {
      method: 'POST',
      headers: { authorization: auth(role) },
      body: form,
    });
    expect(res.status).toBe(201);
    return (await res.json()) as { fileId: UUID; sha256: string };
  }

  /**
   * Version de document approuvée (PDF synthétique déposé à M0). Le circuit d'approbation
   * documentaire de M0 (revue, signatures `reviewed` et `approved`) est hors du périmètre de D3 :
   * le jeu d'essai fixe le statut `approved` de la version déposée.
   */
  async function approvedPdf(title: string): Promise<UUID> {
    const file = await upload('qa', `${title}.pdf`, `%PDF-1.7 SYNTH ${title}`, 'application/pdf');
    const doc = await call<{ currentVersion: { id: UUID } }>('qa', 'post', '/api/v1/m0/documents', {
      type: 'report',
      title: `SYNTH ${title}`,
      module: 'm4',
      language: 'fr',
      classificationCode: CLASSIFICATION,
      source: { kind: 'upload', fileId: file.fileId },
    });
    expect(doc.status).toBe(201);
    await db.prisma.documentVersion.update({
      where: { id: doc.body.currentVersion.id },
      data: { status: 'in_review', hashSha256: file.sha256, lockedAt: new Date() },
    });
    await db.prisma.documentVersion.update({
      where: { id: doc.body.currentVersion.id },
      data: { status: 'approved' },
    });
    return doc.body.currentVersion.id;
  }

  /**
   * Parcours de M6 en mode paquet (affaires réglementaires) : assemblage sans dossier (courriel),
   * signature `submitted` (OIDC frais), mise en file, passage en `manual_pending` par le
   * processeur, envoi manuel consigné avec preuve.
   */
  async function sendInPackageMode(submissionId: UUID, sentAt: string, ra = 'regulatory_affairs') {
    const detail = await call<{ currentPackageId: UUID }>(
      ra,
      'get',
      `/api/v1/m6/submissions/${submissionId}`,
    );
    expect(detail.status).toBe(200);
    const pkgId = detail.body.currentPackageId;
    const assembled = await call(ra, 'post', `/api/v1/m6/packages/${pkgId}/assemble`, {
      format: 'non_ectd',
    });
    expect(assembled.status).toBe(200);
    const ch = await call<{ reauthUrl: string }>(
      ra,
      'post',
      `/api/v1/m6/packages/${pkgId}/sign-challenge`,
    );
    expect(ch.status).toBeLessThan(300);
    const signed = await call(ra, 'post', `/api/v1/m6/packages/${pkgId}/sign`, {
      esign: await proof(ra, ch.body),
    });
    expect(signed.status).toBe(200);
    const queued = await call<{ transmission: { id: UUID } }>(
      ra,
      'post',
      `/api/v1/m6/packages/${pkgId}/transmit`,
      { channel: 'email', environment: 'production' },
    );
    expect(queued.status).toBe(201);
    const tid = queued.body.transmission.id;
    await waitFor(async () => {
      const t = await call<{ transmission: { status: string } }>(
        ra,
        'get',
        `/api/v1/m6/transmissions/${tid}`,
      );
      return t.body.transmission?.status === 'manual_pending' ? t : undefined;
    });
    const proofFile = await upload(
      ra,
      'envoi.eml',
      'Courriel envoyé (synthétique)',
      'message/rfc822',
    );
    const recorded = await call(ra, 'post', `/api/v1/m6/transmissions/${tid}/manual-record`, {
      sentAt,
      proofs: [{ kind: 'eml', file: proofFile }],
    });
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(200);
  }

  type Deadline = { rule: string; status: string; metAt?: string };
  async function deadlineOf(role: string, url: string, rule: string) {
    const r = await call<{ deadlines: Deadline[] }>(role, 'get', url);
    return r.body.deadlines?.find((d) => d.rule === rule);
  }

  it('@REQ-M4-001 @REQ-M4-002 @REQ-M4-003 @REQ-M4-006 @REQ-M4-014 Scénario: D3 — rappel de type I sur la pile réelle : FRM-0356 24 h et stratégie 72 h par M6, échéances met, lancement bloqué', async () => {
    // 1. Mouvements de stock importés (réception, vente) puis acceptés.
    const rows = [
      {
        erp_movement_id: 'D3-MV-1',
        movement_type: 'receipt',
        occurred_at: new Date(Date.now() - 20 * 86_400_000).toISOString(),
        din: DIN,
        lot_number: 'SYNTH-D3-L1',
        expiry_date: '2028-06-30',
        qty_units: 1000,
      },
      {
        erp_movement_id: 'D3-MV-2',
        movement_type: 'sale',
        occurred_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
        din: DIN,
        lot_number: 'SYNTH-D3-L1',
        expiry_date: '2028-06-30',
        qty_units: -200,
        written_order_ref: 'WO-D3-1',
        customer_external_id: 'C-D3-1',
      },
    ];
    const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    const batch = await call<{ id: UUID; status: string }>(
      'regulatory_affairs',
      'post',
      '/api/v1/m4/imports',
      {
        kind: 'stock_movements',
        schemaVersion: 'm4-import/1.0',
        periodStart: day(30),
        periodEnd: day(0),
        periodClosed: false,
        sha256: sha256Hex(canonicalJson(rows)),
        rows,
      },
    );
    expect(batch.status).toBe(202);
    expect(batch.body.status).toBe('validating');
    const accepted = await call<{ status: string }>(
      'qa',
      'post',
      `/api/v1/m4/imports/${batch.body.id}/accept`,
      {},
    );
    expect(accepted.body.status).toBe('accepted');
    const lot = await db.prisma.m4Lot.findFirstOrThrow({ where: { lotNumber: 'SYNTH-D3-L1' } });
    // Dépôt d'un fichier JSONL + manifeste (multipart, écran E16) : lignes et fichier en WORM.
    const jsonl = `${JSON.stringify({ ...rows[0], erp_movement_id: 'D3-MV-3', lot_number: 'SYNTH-D3-L2' })}\n`;
    const bytes = new TextEncoder().encode(jsonl);
    const form = new FormData();
    form.append(
      'file',
      new Blob([jsonl], { type: 'application/x-ndjson' }),
      'stock_movements_20261129_1.jsonl',
    );
    form.append(
      'manifest',
      new Blob(
        [
          JSON.stringify({
            schemaVersion: 'm4-import/1.0',
            kind: 'stock_movements',
            periodStart: day(30),
            periodEnd: day(0),
            periodClosed: false,
            rowCount: 1,
            sha256: sha256Hex(bytes),
          }),
        ],
        { type: 'application/json' },
      ),
      'stock_movements_20261129_1.jsonl.manifest.json',
    );
    const up = await fetch(`${base}/api/v1/m4/imports`, {
      method: 'POST',
      headers: { authorization: auth('regulatory_affairs') },
      body: form,
    });
    expect(up.status).toBe(202);
    const fileBatch = (await up.json()) as { status: string; fileRef: string | null };
    expect(fileBatch.status).toBe('validating');
    expect(fileBatch.fileRef).toBeTruthy();

    // 2. ERS et décision signée (approved, responsable AQ) : rappel de type I, jour 0.
    const hha = await call<{ id: UUID }>('qa', 'post', '/api/v1/m4/hha', {
      sourceType: 'licensor_notice',
      hazard: 'Contamination particulaire (synthétique).',
      exposedPopulation: 'Patients adultes (synthétique).',
      probability: 'medium',
      severity: 'serious',
      medicalNecessity: FULL_ANNEX_A,
      shortageRisk: false,
    });
    expect(hha.status).toBe(201);
    const decision = {
      decision: 'recall',
      proposedClass: 'I',
      recall: {
        lotIds: [lot.id],
        levels: ['wholesaler', 'retail_pharmacy', 'hospital'],
        reason: 'Contamination particulaire (synthétique).',
        problemIdentifiedAt: new Date(Date.now() - 3_600_000).toISOString(),
        plannedStartAt: new Date(Date.now() + 4 * 86_400_000).toISOString(),
        plannedEndAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
        causesShortage: false,
        orderedByMinister: false,
      },
    };
    const dch = await call<{ reauthUrl: string }>(
      'qa',
      'post',
      `/api/v1/m4/hha/${hha.body.id}/decide/challenge`,
      decision,
    );
    expect(dch.status).toBe(200);
    const decided = await call<{ recallId: UUID }>(
      'qa',
      'post',
      `/api/v1/m4/hha/${hha.body.id}/decide`,
      {
        ...decision,
        esign: await proof('qa', dch.body),
      },
    );
    expect(decided.status).toBe(200);
    const recallId = decided.body.recallId;
    const recallUrl = `/api/v1/m4/recalls/${recallId}`;
    expect((await deadlineOf('qa', recallUrl, 'M4_RECALL_HC_INITIAL_24H'))?.status).toBe('open');

    // 3. FRM-0356 initial → M6 (HC_ROEB, courriel, mode paquet, compte de service de M4).
    const initial = await call<{ submissionId: UUID }>('qa', 'post', `${recallUrl}/hc-reports`, {
      type: 'initial_24h',
      documentVersionId: await approvedPdf('frm0356'),
    });
    expect(initial.status).toBe(201);
    const sub = await db.prisma.submission.findUniqueOrThrow({
      where: { id: initial.body.submissionId },
    });
    expect(sub).toMatchObject({ authority: 'HC_ROEB', channel: 'email', sourceModule: 'm4' });
    // Envoi consigné après la décision (jour 0) : `metAt` ne peut précéder le jour 0.
    const sentAt = new Date().toISOString();
    await sendInPackageMode(initial.body.submissionId, sentAt);
    // INT-03 : M4 consomme `submission.transmission.sent` et marque son échéance `met`.
    const met = await waitFor(async () => {
      const d = await deadlineOf('qa', recallUrl, 'M4_RECALL_HC_INITIAL_24H');
      return d?.status === 'met' ? d : undefined;
    });
    expect(Date.parse(met.metAt!)).toBe(Date.parse(sentAt));

    // 4. Stratégie (72 h).
    const strategy = await call<{ submissionId: UUID }>('qa', 'post', `${recallUrl}/hc-reports`, {
      type: 'strategy_72h',
      documentVersionId: await approvedPdf('strategie'),
    });
    expect(strategy.status).toBe(201);
    await sendInPackageMode(strategy.body.submissionId, new Date().toISOString());
    await waitFor(async () => {
      const d = await deadlineOf('qa', recallUrl, 'M4_RECALL_HC_STRATEGY_72H');
      return d?.status === 'met' ? d : undefined;
    });

    // 5. Lancement bloqué sans copie des communications transmise (409).
    for (const language of ['fr', 'en']) {
      const c = await call('qa', 'post', `${recallUrl}/communications`, {
        audience: 'consignees',
        language,
        documentVersionId: await approvedPdf(`lettre-${language}`),
      });
      expect(c.status).toBe(201);
    }
    const phone = await call('qa', 'post', `${recallUrl}/phone-notice`, {
      at: new Date().toISOString(),
    });
    expect(phone.status).toBe(200);
    const lch = await call<{ reauthUrl: string }>(
      'qa',
      'post',
      `${recallUrl}/launch/challenge`,
      {},
    );
    expect(lch.status).toBe(200);
    const blocked = await call<{ error?: { details?: { reason?: string } } }>(
      'qa',
      'post',
      `${recallUrl}/launch`,
      {
        esign: await proof('qa', lch.body),
      },
    );
    expect(blocked.status).toBe(409);
    expect(blocked.body.error?.details?.reason).toBe('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY');
    // Piste d'audit : écritures de M4 et de M6 enregistrées.
    expect(
      await db.prisma.auditEvent.count({
        where: { entityType: { in: ['recall', 'hha', 'import_batch', 'submission_package'] } },
      }),
    ).toBeGreaterThan(3);
  }, 240_000);

  it('@REQ-M4-040 @REQ-M4-041 @REQ-M4-048 Scénario: D4 — vol de stupéfiant : incident RSD, police 24 h, ministre 72 h par M6 (pile réelle)', async () => {
    const oxy = await db.prisma.substance.findFirstOrThrow({ where: { innEn: 'oxycodone' } });
    const knowledgeAt = new Date(Date.now() - 30 * 60_000).toISOString();
    // Écart M1 : M1 ne publie pas encore `icsr.case.special_situation_flagged` (INT-05) ;
    // l'incident est saisi par la personne qualifiée avec le jour 0 de l'intake (voir README).
    const inc = await call<{ id: UUID }>('qp_rsd', 'post', '/api/v1/m4/rsd/incidents', {
      facilityLicenceId: FACILITY_LICENCE,
      knowledgeAt,
      description: 'Vol de comprimés signalé dans un cas d’EI (synthétique, aucune PII).',
      lines: [{ substanceId: oxy.id, qtyUnits: 12 }],
    });
    expect(inc.status).toBe(201);
    const url = `/api/v1/m4/rsd/incidents/${inc.body.id}`;
    // Indéterminé : police 24 h et ministre 72 h programmées dès la création (prudence).
    expect((await deadlineOf('qp_rsd', url, 'M4_RSD_THEFT_POLICE_24H'))?.status).toBe('open');
    const q = await call('qp_rsd', 'post', `${url}/qualify`, { type: 'theft' });
    expect(q.status).toBe(200);
    const police = await call('qp_rsd', 'post', `${url}/police-report`, {
      policeService: 'Service de police fictif',
      policeFileNumber: 'SYNTH-2027-001',
      reportedAt: new Date().toISOString(),
    });
    expect(police.status).toBe(200);
    expect((await deadlineOf('qp_rsd', url, 'M4_RSD_THEFT_POLICE_24H'))?.status).toBe('met');
    // Déclaration au ministre par M6 (HC_OCS, courriel, mode paquet).
    const report = await call<{ submissionId?: UUID }>('qp_rsd', 'post', `${url}/hc-report`, {
      hcChannel: 'email',
      documentVersionId: await approvedPdf('perte-vol'),
    });
    expect(report.status).toBe(200);
    const row = await db.prisma.m4RsdIncident.findUniqueOrThrow({ where: { id: inc.body.id } });
    expect(row.submissionId).toBeTruthy();
    // §4 de M6 : un envoi au BSC (HC_OCS) est signé par la personne qualifiée (qp_rsd).
    await sendInPackageMode(row.submissionId as UUID, new Date().toISOString(), 'qp_rsd');
    await waitFor(async () => {
      const d = await deadlineOf('qp_rsd', url, 'M4_RSD_THEFT_MINISTER_72H');
      return d?.status === 'met' ? d : undefined;
    });
  }, 240_000);

  it.todo(
    'D4 — création automatique de l’incident depuis le cas M1 : attend l’émetteur M1 de icsr.case.special_situation_flagged (INT-05)',
  );
  it('@REQ-M2-001 @REQ-M2-007 @REQ-M2-020 Scénario: D5 — RSA compilé depuis M1 et M3, signé PSQ, sur la pile réelle', async () => {
    // Substance de référence : celle du DIN fictif (jeu synthétique).
    const presentation = await db.prisma.productPresentation.findUniqueOrThrow({
      where: { din: DIN },
    });
    const { substanceId } = await db.prisma.productSubstance.findFirstOrThrow({
      where: { productId: presentation.productId },
    });
    // Calendrier annuel dont la DLP est passée : période du 2025-11-01 au 2026-10-31.
    const ibd = '2015-11-01';
    const evidence = await upload(
      'pv_specialist',
      'ibd.pdf',
      '%PDF-1.7 SYNTH IBD',
      'application/pdf',
    );
    expect(
      (
        await call('pv_specialist', 'put', `/api/v1/m2/reference-dates/${substanceId}`, {
          ibd,
          ibdSource: 'licensor',
          evidenceAttachmentId: evidence.fileId,
        })
      ).status,
    ).toBeLessThan(300);
    const schedule = await call<{ id: UUID }>('pv_specialist', 'post', '/api/v1/m2/schedules', {
      substanceId,
      presentationIds: [presentation.id],
      anchor: 'ibd',
      anchorDate: ibd,
      firstPeriodStart: '2025-11-01',
      periodMonths: 12,
      defaultFormat: 'pbrer',
    });
    expect(schedule.status).toBe(201);
    // Approbation signée du calendrier (pv_head, OIDC frais) : crée le rapport de la période.
    const sc = await call<{ reauthUrl: string }>(
      'pv_head',
      'post',
      `/api/v1/m2/schedules/${schedule.body.id}/sign-challenge`,
      { meaning: 'approved' },
    );
    expect(sc.status).toBe(201);
    const approved = await call(
      'pv_head',
      'post',
      `/api/v1/m2/schedules/${schedule.body.id}/approve`,
      {
        esign: await proof('pv_head', sc.body),
      },
    );
    expect(approved.status).toBeLessThan(300);
    // Cycle du planificateur (compte de service de M2) : gel à la DLP.
    const tick = await fetch(`${base}/api/v1/m2/jobs/asr_tick/run`, {
      method: 'POST',
      headers: { authorization: `Bearer ${m2ServiceToken}` },
    });
    expect(tick.status).toBeLessThan(300);
    const reports = await call<{ items: { id: UUID; status: string; scheduleId?: UUID }[] }>(
      'pv_specialist',
      'get',
      '/api/v1/m2/reports',
    );
    const report = reports.body.items.find((r) => r.status === 'data_locked');
    expect(report, JSON.stringify(reports.body.items.map((r) => r.status))).toBeDefined();
    const id = report!.id;
    // Compilation : API agrégée de M1 par HTTP (compte de service) et synthèse de M3 en processus.
    // Version MedDRA de la compilation : M1 active le MedDRA fictif (signature pv_head) et publie
    // `icsr.meddra_version.activated`, consommé par M2 (file `m2` de l'API).
    const meddra = buildVersionData(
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
      meddra,
    );
    const mc = await call<{ reauthUrl: string }>(
      'pv_head',
      'post',
      '/api/v1/m1/meddra/versions/29.1/sign-challenge',
    );
    expect(mc.status, JSON.stringify(mc.body)).toBe(201);
    const activated = await call('pv_head', 'post', '/api/v1/m1/meddra/versions/29.1/activate', {
      esign: await proof('pv_head', mc.body),
    });
    expect(activated.status, JSON.stringify(activated.body)).toBeLessThan(300);
    const snap = await waitFor(async () => {
      const r = await call<{ id: UUID }>(
        'pv_specialist',
        'post',
        `/api/v1/m2/reports/${id}/compile`,
        {
          exposureDatasetIds: [],
          exposureUnavailableJustification: 'SYNTH : ventes non reçues (QO-65)',
        },
      );
      return r.status === 201 ? r : undefined;
    });
    expect(snap.status, JSON.stringify(snap.body)).toBe(201);
    const full = await call<{ literatureSummary?: unknown; tabulations?: unknown }>(
      'pv_specialist',
      'get',
      `/api/v1/m2/reports/${id}/compilation/${snap.body.id}`,
    );
    expect(full.status).toBe(200);
    expect(full.body.literatureSummary).toBeDefined();
    // Lecture de M1 par son API agrégée (HTTP, compte de service), reproductible à `asOf`.
    const m1 = full.body as {
      m1Query?: { asOf?: string; substanceId?: string };
      m1CaseIds?: unknown;
    };
    expect(m1.m1Query?.substanceId).toBe(substanceId);
    expect(m1.m1Query?.asOf).toBeTruthy();
    expect(Array.isArray(m1.m1CaseIds)).toBe(true);
    // Document du rapport (gabarit), conclusion sur le changement important.
    const doc = await call('pv_specialist', 'post', `/api/v1/m2/reports/${id}/document`, {
      templateCode: 'TPL-M2-ASR-CA',
      language: 'fr',
    });
    expect(doc.status, JSON.stringify(doc.body)).toBeLessThan(300);
    const conclusion = await call(
      'pv_specialist',
      'post',
      `/api/v1/m2/reports/${id}/significant-change`,
      {
        conclusion: 'none',
        rationale: 'SYNTH : aucun enjeu émergent pendant la période.',
      },
    );
    expect(conclusion.status, JSON.stringify(conclusion.body)).toBeLessThan(300);
    // Signatures : auteur, révision PSQ (medical_reviewer), approbation PSQ (pv_head).
    for (const [role, meaning, to] of [
      ['pv_specialist', 'authored', 'in_review'],
      ['medical_reviewer', 'reviewed', 'final'],
      ['pv_head', 'approved', 'final'],
    ] as const) {
      const ch = await call<{ reauthUrl: string }>(
        role,
        'post',
        `/api/v1/m2/reports/${id}/sign-challenge`,
        { meaning },
      );
      expect(ch.status, JSON.stringify(ch.body)).toBe(201);
      const t = await call(role, 'post', `/api/v1/m2/reports/${id}/transition`, {
        to,
        esign: await proof(role, ch.body),
      });
      expect(t.status, `${meaning} ${JSON.stringify(t.body)}`).toBeLessThan(300);
    }
    // La version approuvée est rendue en PDF/A puis signée (file de M0) ; M2 passe alors à `final`.
    let last = '';
    const final = await waitFor(async () => {
      const r = await call<{
        status: string;
        sigChangeConclusion: string;
        deadlines: { rule: string; status: string }[];
      }>('qa', 'get', `/api/v1/m2/reports/${id}`);
      last = r.body.status;
      return r.body.status === 'final' ? r : undefined;
    }, 90_000).catch(async () => {
      const versions = await db.prisma.documentVersion.findMany({
        where: { document: { module: 'm2' } },
        select: { status: true },
      });
      throw new Error(`rapport resté à ${last} (versions ${JSON.stringify(versions)})`);
    });
    expect(final.body.status).toBe('final');
    expect(final.body.sigChangeConclusion).toBe('none');
    expect(final.body.deadlines.find((d) => d.rule === 'M2_HC_ASR_FINALIZE_70D')?.status).toBe(
      'met',
    );
  }, 240_000);
});
