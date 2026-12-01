/**
 * Démarrage et arrêt propre du travailleur (PostgreSQL et Redis locaux) : le cycle des
 * échéances détecte un manquement, le relais publie l'événement de l'outbox, puis `SIGTERM`
 * ferme les files et la connexion. REQ-M0-064. Données synthétiques seulement.
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { m1, type TxClient, type UUID } from '@biovigil/contracts';
import { ConfigError } from '@biovigil/config';
import { DeadlineRuleRegistry, FakeClock, PrismaDeadlineService } from '@biovigil/deadlines';
import { createInMemoryCore } from '@biovigil/testing';
import { runWorker } from '../src/main.js';
import { UnavailableAuditService, createWorker } from '../src/worker.js';
import {
  FakeSignals,
  REDIS_URL,
  createMigratedDb,
  hasServices,
  purgeQueues,
  queuePrefix,
  waitFor,
} from './helpers.js';

const PV_HEAD = '0190d000-0000-7000-8000-0000000000c1' as UUID;

describe.skipIf(!hasServices)('travailleur : démarrage et arrêt', () => {
  let db: { url: string; drop: () => Promise<void> };
  let prisma: PrismaClient;

  beforeAll(async () => {
    db = await createMigratedDb('run');
    prisma = new PrismaClient({ datasourceUrl: db.url });
    await prisma.user.create({
      data: {
        id: PV_HEAD,
        oidcIssuer: 'https://idp.exemple.test',
        oidcSubject: 'sub-pvhead',
        email: 'pvhead@exemple.test',
        displayName: 'Responsable PV synthétique',
        status: 'active',
      },
    });
    await prisma.role.create({
      data: { code: 'pv_head', labelKey: 'core.roles.pv_head', privileged: false, permissions: [] },
    });
    await prisma.userRoleAssignment.create({
      data: {
        userId: PV_HEAD,
        roleCode: 'pv_head',
        requestedBy: PV_HEAD,
        validFrom: new Date('2020-01-01T00:00:00Z'),
      },
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('REQ-M0-064 : manquement détecté, événement relayé, arrêt propre sur SIGTERM', async () => {
    const clock = new FakeClock('2027-03-02T15:00:00Z');
    const core = createInMemoryCore({ strictEntityTypes: false });
    const signals = new FakeSignals();
    const ticks: number[] = [];
    const prefix = queuePrefix('run');
    onTestFinished(() => purgeQueues(prefix, REDIS_URL!));
    const running = await runWorker(
      { DATABASE_URL: db.url, REDIS_URL: REDIS_URL!, NODE_ENV: 'test' },
      {
        audit: core.audit,
        clock,
        queuePrefix: prefix,
        tickEveryMs: 150,
        outboxPollIntervalMs: 50,
        onTick: (r) => ticks.push(r.missed),
      },
      signals,
    );
    const service = new PrismaDeadlineService({
      prisma,
      rules: new DeadlineRuleRegistry([m1.M1_MANIFEST]),
      bus: running.worker.events.bus,
      audit: core.audit,
      clock,
    });
    const view = await prisma.$transaction((tx) =>
      service.forModule('m1').schedule(
        {
          actor: { kind: 'service', id: randomUUID() as UUID, roles: [], permissions: new Set() },
          locale: 'fr',
          correlationId: 'test-worker',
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
    await waitFor(async () => {
      const ev = await prisma.eventOutbox.findFirst({ where: { name: 'core.deadline.missed' } });
      return Boolean(ev?.publishedAt);
    });
    // onTick est appelé après la validation du tick : sur un exécuteur lent, le relais peut
    // publier l'événement avant que le rappel n'ait été invoqué.
    await waitFor(async () => ticks.some((m) => m === 1));
    // Escalades notifiées en interne au pv_head actif (pont des notifications, M0-47).
    await waitFor(
      async () => (await prisma.notification.count({ where: { recipientId: PV_HEAD } })) >= 2,
    );
    const notes = await prisma.notification.findMany({ where: { recipientId: PV_HEAD } });
    expect(
      notes.every((n) => n.templateCode === 'core.deadline_escalated' && n.channel === 'in_app'),
    ).toBe(true);
    signals.emit('SIGTERM');
    await running.stopped;
    await running.stop(); // idempotent
    expect(running.worker.deadlines.runner.queue.closing).toBeDefined();
  });

  it('refuse une configuration incomplète sans révéler de valeur', async () => {
    await expect(runWorker({ DATABASE_URL: db.url }, {}, new FakeSignals())).rejects.toBeInstanceOf(
      ConfigError,
    );
  });

  it('sans audit configuré, aucune écriture n’est faite (UnavailableAuditService)', async () => {
    const audit = new UnavailableAuditService();
    for (const call of [
      () => audit.record(),
      () => audit.query(),
      () => audit.history(),
      () => audit.verifyChain(),
      () => audit.exportForInspection(),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'INVALID_STATE' });
    }
    const prefix = queuePrefix('noaudit');
    onTestFinished(() => purgeQueues(prefix, REDIS_URL!));
    const worker = createWorker({ prisma, redisUrl: REDIS_URL!, queuePrefix: prefix });
    await worker.start();
    await worker.start(); // idempotent
    await worker.close();
  });
});
