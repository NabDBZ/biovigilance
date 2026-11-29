/**
 * Audit réel du travailleur (INT-D1) : `runWorker` branche `PostgresAuditService` à partir de
 * l'environnement (KEK locales éphémères, stockage local WORM simulé), enregistre les tâches
 * `AUDIT_JOBS` (cron en heure de l'Est) ; ancrage puis vérification de la chaîne. Un manquement
 * d'échéance est audité par la piste réelle (plus `UnavailableAuditService`). REQ-M0-022.
 * Données synthétiques seulement.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { m1, type TxClient, type UUID } from '@biovigil/contracts';
import { PostgresAuditService } from '@biovigil/audit';
import { DeadlineRuleRegistry, FakeClock, PrismaDeadlineService } from '@biovigil/deadlines';
import { runWorker } from '../src/main.js';
import {
  FakeSignals,
  REDIS_URL,
  createMigratedDb,
  hasServices,
  purgeQueues,
  queuePrefix,
  waitFor,
} from './helpers.js';

describe.skipIf(!hasServices)('travailleur : audit réel et tâches de la piste', () => {
  let db: { url: string; drop: () => Promise<void> };
  let prisma: PrismaClient;
  let root: string;

  beforeAll(async () => {
    db = await createMigratedDb('audit');
    prisma = new PrismaClient({ datasourceUrl: db.url });
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-wrk-audit-'));
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('REQ-M0-022 : AUDIT_JOBS enregistrées ; manquement audité ; ancrage WORM puis vérification', async () => {
    const prefix = queuePrefix('audit');
    onTestFinished(() => purgeQueues(prefix, REDIS_URL!, ['audit']));
    const clock = new FakeClock('2027-03-02T15:00:00Z');
    const running = await runWorker(
      {
        DATABASE_URL: db.url,
        REDIS_URL: REDIS_URL!,
        NODE_ENV: 'test',
        PII_LOCAL_KEKS: `kek-test:${randomBytes(32).toString('base64')}`,
        PII_LOCAL_KEK_CURRENT: 'kek-test',
        PII_BLIND_INDEX_KEY: randomBytes(32).toString('base64'),
        STORAGE_DRIVER: 'local',
        STORAGE_BUCKET: 'biovigil-test',
        STORAGE_LOCAL_ROOT: root,
        STORAGE_LOCAL_SIGNING_KEY: 'cle-de-test-synthetique-non-secrete-0123456789',
      },
      { clock, queuePrefix: prefix, tickEveryMs: 150, outboxPollIntervalMs: 50 },
      new FakeSignals(),
    );
    onTestFinished(() => running.stop());
    const { worker } = running;
    expect(worker.audit).toBeInstanceOf(PostgresAuditService);
    const schedulers = await worker.auditJobs!.queue.getJobSchedulers();
    expect(schedulers.map((s) => [s.key, s.pattern, s.tz]).sort()).toEqual([
      ['audit-chain-anchor', '0 * * * *', 'America/Toronto'],
      ['audit-chain-verify', '0 2 * * *', 'America/Toronto'],
    ]);

    // Manquement détecté par le cycle et audité par la piste réelle.
    const service = new PrismaDeadlineService({
      prisma,
      rules: new DeadlineRuleRegistry([m1.M1_MANIFEST]),
      bus: worker.events.bus,
      audit: worker.audit,
      clock,
    });
    const view = await prisma.$transaction((tx) =>
      service.forModule('m1').schedule(
        {
          actor: { kind: 'service', id: randomUUID() as UUID, roles: [], permissions: new Set() },
          locale: 'fr',
          correlationId: 'test-worker-audit',
          tx: tx as unknown as TxClient,
        },
        {
          rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
          entity: { module: 'm1', type: 'icsr_case', id: randomUUID() as UUID },
          day0: '2027-03-01',
          day0Evidence: { note: 'jour 0 synthétique' },
        },
      ),
    );
    clock.set('2027-03-20T12:00:00Z');
    await waitFor(async () => {
      const row = await prisma.deadline.findUnique({ where: { id: view.id } });
      return row?.status === 'missed';
    });
    const events = await prisma.auditEvent.findMany({
      where: { entityId: view.id },
      orderBy: { seq: 'asc' },
    });
    expect(events.map((e) => e.entityType)).toContain('deadline');
    expect(events.length).toBeGreaterThanOrEqual(2);

    // Ancrage de la tête de chaîne (fichier WORM) puis vérification complète.
    const anchored = (await worker.auditJobs!.run('audit-chain-anchor')) as {
      anchor: { upToSeq: bigint } | null;
      verification: { ok: boolean };
    };
    expect(anchored.verification.ok).toBe(true);
    expect(anchored.anchor).not.toBeNull();
    expect(await prisma.fileObject.count()).toBeGreaterThanOrEqual(1);
    const verified = (await worker.auditJobs!.run('audit-chain-verify')) as { ok: boolean };
    expect(verified.ok).toBe(true);
  });
});
