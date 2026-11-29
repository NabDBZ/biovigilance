/**
 * Suite de contrat `DeadlineService` (`@biovigil/testing/contract-tests/business`) exécutée sur
 * l'implémentation réelle `PrismaDeadlineService` (PostgreSQL), comme sur le simulacre : mêmes
 * calculs (`compute`, `notAfter`), même `markMet` (INT-03 : `metAt` = instant de la preuve).
 * Lot M0-59c. Données synthétiques seulement.
 *
 * Adaptateur : chaque appel ouvre sa transaction Prisma (le contrat transmet un contexte) ; la
 * preuve du jour 0, obligatoire dans l'implémentation réelle, est fournie par défaut.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, it } from 'vitest';
import type {
  Actor,
  AuditService,
  DeadlineService,
  ModuleCode,
  RequestContext,
  TxClient,
  UUID,
} from '@biovigil/contracts';
import { DeadlineRuleRegistry, FakeClock, PrismaDeadlineService } from '@biovigil/deadlines';
import {
  CONTRACT_DEADLINE_RULES,
  deadlineServiceContract,
} from '@biovigil/testing/contract-tests/business';
import { createScratchDb, hasDatabase, type ScratchDb } from './support/scratch-db.js';
import { realBus } from './support/real-core.js';

/** Audit minimal : la piste d'audit réelle est couverte par `@biovigil/deadlines` et l'audit. */
const recordingAudit = {
  record: async () => ({ eventId: randomUUID(), seq: 0 }),
} as unknown as AuditService;

/**
 * Registre des règles synthétiques du contrat. `DeadlineRuleRegistry` n'admet que les règles du
 * registre 04 §2 : les codes `M<n>_CONTRACT_TEST_*` n'y figurent pas (volontairement).
 */
function contractRules(): DeadlineRuleRegistry {
  const byCode = new Map(CONTRACT_DEADLINE_RULES.map((r) => [r.code, r]));
  const registry = Object.create(DeadlineRuleRegistry.prototype) as DeadlineRuleRegistry;
  Object.assign(registry, { byCode });
  return registry;
}

function ctxOf(id: UUID, permissions: string[]): RequestContext {
  const actor: Actor = { kind: 'user', id, roles: ['pv_head'], permissions: new Set(permissions) };
  return { actor, locale: 'fr', correlationId: `contract-${randomBytes(4).toString('hex')}` };
}

if (hasDatabase) {
  let db: ScratchDb;
  let service: PrismaDeadlineService;
  const clock = new FakeClock('2027-06-09T14:00:00Z');
  const users: Record<'owner' | 'waiver', UUID> = {
    owner: randomUUID() as UUID,
    waiver: randomUUID() as UUID,
  };

  beforeAll(async () => {
    db = await createScratchDb('deadlines_contract');
    for (const [handle, id] of Object.entries(users)) {
      await db.prisma.user.create({
        data: {
          id,
          oidcIssuer: 'https://idp.example.test/synthetique',
          oidcSubject: `contract-${handle}-${randomBytes(3).toString('hex')}`,
          email: `contract.${handle}@example.test`,
          displayName: `Utilisateur fictif ${handle}`,
          status: 'active',
        },
      });
    }
    service = new PrismaDeadlineService({
      prisma: db.prisma,
      rules: contractRules(),
      bus: realBus(db.prisma),
      audit: recordingAudit,
      clock,
    });
  }, 180_000);

  afterAll(async () => {
    await db?.drop();
  });

  const inTx = <T>(ctx: RequestContext, fn: (c: RequestContext & { tx: TxClient }) => Promise<T>) =>
    db.prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }), {
      timeout: 20_000,
    });

  /** Vue d'un module, une transaction par appel. */
  const forModule = (module: ModuleCode): DeadlineService => {
    const inner = service.forModule(module);
    return {
      compute: (rule, input, calendar) => inner.compute(rule, input, calendar),
      schedule: (ctx, input) =>
        inTx(ctx, (c) =>
          inner.schedule(c, {
            day0Evidence: { note: 'preuve synthétique du jour 0 (suite de contrat)' },
            ...input,
          }),
        ),
      markMet: (ctx, id, evidence) => inTx(ctx, (c) => inner.markMet(c, id, evidence)),
      waive: (ctx, id, justification, signatureId) =>
        inTx(ctx, (c) => inner.waive(c, id, justification, signatureId)),
      restart: (ctx, id, newDay0, reason) =>
        inTx(ctx, (c) => inner.restart(c, id, newDay0, reason)),
      listForEntity: (entity) => inner.listForEntity(entity),
      query: (ctx, filter, page) => inner.query(ctx, filter, page),
    };
  };

  deadlineServiceContract('PrismaDeadlineService (PostgreSQL)', () => ({
    forModule,
    // Le contexte du contrat n'est jamais utilisé comme transaction (adaptateur ci-dessus).
    ctx: { ...ctxOf(users.owner, ['core.deadline.read']), tx: {} as TxClient },
    waiver: {
      ...ctxOf(users.waiver, ['core.deadline.read', 'core.deadline.waive']),
      tx: {} as TxClient,
    },
    approveWaiver: async (ctx) => {
      const row = await db.prisma.signature.create({
        data: {
          targetKind: 'entity_snapshot',
          snapshotId: randomUUID(),
          signerUserId: ctx.actor.id,
          signerPrintedName: 'Signataire fictif',
          meaning: 'approved',
          meaningStatementFr: 'J’approuve',
          meaningStatementEn: 'I approve',
          authMethod: 'oidc_reauth_mfa',
          authTime: clock.now(),
          signedHash: 'a'.repeat(64),
          auditEventId: randomUUID(),
        },
      });
      return row.id as UUID;
    },
    setNow: (iso) => clock.set(iso),
  }));
}

describe.skipIf(hasDatabase)('PrismaDeadlineService (PostgreSQL) — contrat', () => {
  it.skip('TEST_DATABASE_URL absente : suite de contrat sur base ignorée', () => undefined);
});
