/**
 * Service d'échéances contre PostgreSQL (M0-45) : planification, instantané, propriété des
 * règles et de `markMet` (INT-03), dérogation, recommencement, outbox transactionnelle.
 * Données synthétiques seulement.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EntityRef, ScheduleInput, UUID } from '@biovigil/contracts';
import { DeadlineRuleRegistry, PrismaHolidayRepository, readSnapshot } from '../../src/index.js';
import {
  IDS,
  MANIFESTS,
  context,
  createEnv,
  createMigratedDb,
  hasDatabase,
  rejection,
  seedPeople,
  seedSignature,
  type Env,
  type ScratchDb,
} from './helpers.js';

const ADR_15D = 'M1_HC_SERIOUS_DOMESTIC_ADR_15D';
const RECALL_24H = 'M4_RECALL_HC_INITIAL_24H';
const RECALL_COMMS = 'M4_RECALL_COMMS_PRELAUNCH';
const SHORTAGE_5D = 'M4_SHORTAGE_ANTICIPATED_LE6M_5D';

const m1Case = (): EntityRef => ({ module: 'm1', type: 'icsr_case', id: randomUUID() as UUID });
const m4Recall = (): EntityRef => ({ module: 'm4', type: 'recall', id: randomUUID() as UUID });

function adrInput(entity = m1Case(), day0 = '2027-06-09'): ScheduleInput {
  return {
    rule: ADR_15D,
    entity,
    day0,
    day0Evidence: { note: 'quatre critères minimaux réunis (synthétique)' },
    owner: { userId: IDS.owner },
  };
}

describe.skipIf(!hasDatabase)('Service d’échéances (PostgreSQL)', () => {
  let db: ScratchDb;
  let env: Env;

  beforeAll(async () => {
    db = await createMigratedDb('svc');
    env = createEnv(db.url);
    await seedPeople(env.prisma);
  });

  afterAll(async () => {
    await env?.prisma.$disconnect();
    await db?.drop();
  });

  const m1 = () => env.service.forModule('m1');
  const m4 = () => env.service.forModule('m4');

  it('REQ-M0-064 REQ-M0-065 : jour 0 + 15 jours civils, 23:59:59 HE, sans report le 24 juin', async () => {
    const view = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput()));
    expect(view.dueAt).toBe('2027-06-25T03:59:59.000Z');
    expect(view.status).toBe('open');
    expect(view.ruleVersion).toBe(1);
    const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: view.id } });
    const snap = readSnapshot(row.ruleSnapshot);
    expect(snap.rule.code).toBe(ADR_15D);
    expect(snap.plan.reminders.map((r) => r.label)).toEqual(['J-5', 'J-2', 'J0']);
    expect(snap.plan.escalations.map((e) => e.level)).toEqual([1, 2]);
    expect(row.day0Evidence).toEqual({ note: 'quatre critères minimaux réunis (synthétique)' });
    const scheduled = await env.outbox('core.deadline.scheduled');
    expect(
      scheduled.some((e) => (e.payload as { deadlineId: string }).deadlineId === view.id),
    ).toBe(true);
    const history = await env.core.audit.history(
      { ...env.core.ctx },
      { module: 'm0', type: 'deadline', id: view.id },
    );
    expect(history.map((h) => h.action)).toEqual(['create']);
  });

  it('est idempotent sur (règle, entité, jour 0)', async () => {
    const input = adrInput();
    const a = await env.inTx(context(), (ctx) => m1().schedule(ctx, input));
    const b = await env.inTx(context(), (ctx) => m1().schedule(ctx, input));
    expect(b.id).toBe(a.id);
    const c = await env.inTx(context(), (ctx) =>
      m1().schedule(ctx, { ...input, day0: '2027-06-10' }),
    );
    expect(c.id).not.toBe(a.id);
  });

  it('refuse une règle d’un autre module, une règle inconnue, un jour 0 sans preuve', async () => {
    expect(
      (await rejection(env.inTx(context(), (ctx) => m4().schedule(ctx, adrInput())))).code,
    ).toBe('FORBIDDEN');
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) =>
            m1().schedule(ctx, { ...adrInput(), rule: 'M1_NOT_DECLARED' }),
          ),
        )
      ).code,
    ).toBe('RULE_UNKNOWN');
    const { day0Evidence: _omit, ...noEvidence } = adrInput();
    expect(
      (await rejection(env.inTx(context(), (ctx) => m1().schedule(ctx, noEvidence)))).key,
    ).toBe('errors.deadlines.day0_evidence_required');
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) =>
            m1().schedule(ctx, { ...adrInput(), dueAt: '2027-07-01T00:00:00Z' }),
          ),
        )
      ).key,
    ).toBe('errors.deadlines.due_at_explicit_only');
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) =>
            m1().schedule(ctx, { ...adrInput(), entity: { ...m4Recall() } }),
          ),
        )
      ).key,
    ).toBe('errors.deadlines.entity_module');
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) => m1().schedule(ctx, { ...adrInput(), day0: 'x' })),
        )
      ).code,
    ).toBe('VALIDATION');
  });

  it('REQ-M0-066 : échéance fixée par l’autorité (explicit) avec rappels J-5, J-2, J0', async () => {
    const view = await env.inTx(context(), (ctx) =>
      m4().schedule(ctx, {
        rule: RECALL_COMMS,
        entity: m4Recall(),
        day0: '2027-03-01',
        dueAt: '2027-03-20T20:00:00Z',
        day0Evidence: { note: 'lettre de l’autorité (synthétique)' },
      }),
    );
    expect(view.dueAt).toBe('2027-03-20T20:00:00.000Z');
    const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: view.id } });
    expect(readSnapshot(row.ruleSnapshot).plan.reminders.map((r) => r.label)).toEqual(
      expect.arrayContaining(['J-5', 'J-2', 'J0']),
    );
  });

  it('règle en heures : day0At obligatoire ; plafond notAfter', async () => {
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) =>
            m4().schedule(ctx, {
              rule: RECALL_24H,
              entity: m4Recall(),
              day0: '2027-03-01',
              day0Evidence: { note: 'décision de rappel (synthétique)' },
            }),
          ),
        )
      ).code,
    ).toBe('VALIDATION');
    const view = await env.inTx(context(), (ctx) =>
      m4().schedule(ctx, {
        rule: RECALL_24H,
        entity: m4Recall(),
        day0: '2027-03-01',
        day0At: '2027-03-01T15:00:00Z',
        notAfter: '2027-03-02T10:00:00Z',
        day0Evidence: { note: 'décision de rappel (synthétique)' },
      }),
    );
    expect(view.dueAt).toBe('2027-03-02T10:00:00.000Z');
  });

  it('REQ-M0-065 : un jour férié approuvé ne reporte rien sans flag (politique none)', async () => {
    const holidays = new PrismaHolidayRepository({ prisma: env.prisma, audit: env.core.audit });
    const ctx = context(IDS.executive, ['core.holiday.manage']);
    const { changeRequestId } = await env.inTx(ctx, (c) =>
      holidays.propose(
        c,
        {
          calendar: 'QC',
          date: '2027-06-24',
          nameFr: 'Fête nationale',
          nameEn: 'National Holiday',
          sourceUrl: 'https://exemple.test/feries',
        },
        'calendrier 2027 (synthétique)',
      ),
    );
    // Application refusée tant que la demande n'est pas approuvée par une autre personne.
    expect((await rejection(env.inTx(ctx, (c) => holidays.apply(c, changeRequestId)))).code).toBe(
      'INVALID_STATE',
    );
    await env.prisma.configChangeRequest.update({
      where: { id: changeRequestId },
      data: { status: 'approved', approvedBy: IDS.executive },
    });
    expect((await rejection(env.inTx(ctx, (c) => holidays.apply(c, changeRequestId)))).code).toBe(
      'FORBIDDEN',
    );
    await env.prisma.configChangeRequest.update({
      where: { id: changeRequestId },
      data: { approvedBy: IDS.qa },
    });
    const applied = await env.inTx(ctx, (c) => holidays.apply(c, changeRequestId));
    expect(applied.approvedBy).toBe(IDS.qa);
    expect((await holidays.list({ calendar: 'QC', year: 2027 })).map((h) => h.date)).toEqual([
      '2027-06-24',
    ]);
    const provider = await holidays.provider(['QC']);
    expect(provider.isHoliday('2027-06-24', ['QC'])).toBe(true);
    const view = await env.inTx(context(), (c) => m1().schedule(c, adrInput()));
    expect(view.dueAt).toBe('2027-06-25T03:59:59.000Z');
  });

  describe('markMet (INT-03)', () => {
    it('REQ-M0-064 : le module propriétaire marque met avec metAt et la preuve', async () => {
      env.clock.set('2027-06-21T00:00:00Z');
      const view = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput()));
      const met = await env.inTx(context(), (ctx) =>
        m1().markMet(ctx, view.id, {
          kind: 'submission_ack',
          ref: 'BIO-SUB-2027-000001',
          metAt: '2027-06-20T14:00:00Z',
        }),
      );
      expect(met.status).toBe('met');
      expect(met.metAt).toBe('2027-06-20T14:00:00.000Z');
      expect(met.lateByMinutes).toBeUndefined();
      const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: view.id } });
      expect(row.metEvidence).toMatchObject({ kind: 'submission_ack', ref: 'BIO-SUB-2027-000001' });
      expect(
        (await env.outbox('core.deadline.met')).some(
          (e) => (e.payload as { deadlineId: string }).deadlineId === view.id,
        ),
      ).toBe(true);
      // Déjà respectée : refus.
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m1().markMet(ctx, view.id, { kind: 'submission_ack', ref: 'x' }),
            ),
          )
        ).code,
      ).toBe('INVALID_STATE');
      env.clock.set('2027-03-01T15:00:00Z');
    });

    it('INT-03 : un autre module ne peut pas marquer l’échéance met', async () => {
      const view = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput()));
      const r = await rejection(
        env.inTx(context(), (ctx) =>
          env.service
            .forModule('m6')
            .markMet(ctx, view.id, { kind: 'submission_ack', ref: 'BIO-SUB-2027-000002' }),
        ),
      );
      expect(r).toEqual({ code: 'FORBIDDEN', key: 'errors.deadlines.not_owner' });
      const m0 = await rejection(
        env.inTx(context(), (ctx) =>
          env.service.forModule('m0').markMet(ctx, view.id, { kind: 'submission_ack', ref: 'x' }),
        ),
      );
      expect(m0.code).toBe('FORBIDDEN');
      const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: view.id } });
      expect(row.status).toBe('open');
    });

    it('refuse une preuve non admise par la règle, un metAt futur, un identifiant inconnu', async () => {
      const view = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput()));
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m1().markMet(ctx, view.id, { kind: 'entity_state', ref: 'x' }),
            ),
          )
        ).key,
      ).toBe('errors.deadlines.evidence_kind');
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m1().markMet(ctx, view.id, {
                kind: 'submission_ack',
                ref: 'x',
                metAt: '2030-01-01T00:00:00Z',
              }),
            ),
          )
        ).key,
      ).toBe('errors.deadlines.met_at_future');
      // INT-03 (M0-59c) : la preuve ne précède jamais le jour 0 (00:00 HE du 9 juin = 04:00Z).
      env.clock.set('2027-06-21T00:00:00Z');
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m1().markMet(ctx, view.id, {
                kind: 'submission_ack',
                ref: 'x',
                metAt: '2027-06-09T03:59:00Z',
              }),
            ),
          )
        ).key,
      ).toBe('errors.deadlines.met_at_before_day0');
      env.clock.set('2027-03-01T15:00:00Z');
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m1().markMet(ctx, randomUUID() as UUID, { kind: 'submission_ack', ref: 'x' }),
            ),
          )
        ).code,
      ).toBe('NOT_FOUND');
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m1().markMet(ctx, view.id, { kind: 'bogus', ref: '' } as never),
            ),
          )
        ).code,
      ).toBe('VALIDATION');
    });

    it('preuve manual_with_document : pièce et signature approved exigées', async () => {
      const view = await env.inTx(context(), (ctx) =>
        m4().schedule(ctx, {
          rule: SHORTAGE_5D,
          entity: m4Recall(),
          day0: '2027-03-01',
          day0Evidence: { note: 'connaissance de la pénurie (synthétique)' },
        }),
      );
      const docId = randomUUID() as UUID;
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m4().markMet(ctx, view.id, { kind: 'manual_with_document', ref: randomUUID() }),
            ),
          )
        ).key,
      ).toBe('errors.deadlines.manual_evidence_incomplete');
      const reviewed = await seedSignature(env.prisma, IDS.qa, 'reviewed');
      expect(
        (
          await rejection(
            env.inTx(context(), (ctx) =>
              m4().markMet(ctx, view.id, {
                kind: 'manual_with_document',
                ref: reviewed,
                documentId: docId,
              }),
            ),
          )
        ).key,
      ).toBe('errors.deadlines.manual_evidence_signature');
      const approved = await seedSignature(env.prisma, IDS.qa);
      const met = await env.inTx(context(), (ctx) =>
        m4().markMet(ctx, view.id, {
          kind: 'manual_with_document',
          ref: approved,
          documentId: docId,
        }),
      );
      expect(met.status).toBe('met');
    });

    it('preuve postérieure à l’échéance : missed avec met_at et late_by_minutes', async () => {
      const view = await env.inTx(context(), (ctx) =>
        m1().schedule(ctx, adrInput(m1Case(), '2027-02-01')),
      );
      // Échéance : 2027-02-16 23:59:59 HE = 2027-02-17T04:59:59Z.
      const met = await env.inTx(context(), (ctx) =>
        m1().markMet(ctx, view.id, {
          kind: 'submission_ack',
          ref: 'BIO-SUB-2027-000003',
          metAt: '2027-02-17T06:00:00Z',
        }),
      );
      expect(met.status).toBe('missed');
      expect(met.lateByMinutes).toBe(61);
      const missed = await env.outbox('core.deadline.missed');
      expect(missed.some((e) => (e.payload as { deadlineId: string }).deadlineId === view.id)).toBe(
        true,
      );
    });
  });

  it('l’événement n’existe que si la transaction est validée (outbox)', async () => {
    const entity = m1Case();
    await rejection(
      env.inTx(context(), async (ctx) => {
        await m1().schedule(ctx, adrInput(entity));
        throw new Error('annulation');
      }),
    );
    expect(await env.service.listForEntity(entity)).toEqual([]);
    const scheduled = await env.outbox('core.deadline.scheduled');
    expect(
      scheduled.some((e) => (e.payload as { entity: { id: string } }).entity.id === entity.id),
    ).toBe(false);
  });

  describe('waive', () => {
    it('exige la permission, une justification et la signature approved du demandeur', async () => {
      const view = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput()));
      const sig = await seedSignature(env.prisma, IDS.pvHead);
      const noPerm = context(IDS.pvHead, []);
      expect(
        (await rejection(env.inTx(noPerm, (ctx) => m1().waive(ctx, view.id, 'motif', sig)))).code,
      ).toBe('FORBIDDEN');
      const pvHead = context(
        IDS.pvHead,
        ['core.deadline.waive', 'core.deadline.read'],
        ['pv_head'],
      );
      expect(
        (await rejection(env.inTx(pvHead, (ctx) => m1().waive(ctx, view.id, '  ', sig)))).code,
      ).toBe('REASON_REQUIRED');
      const other = await seedSignature(env.prisma, IDS.qa);
      expect(
        (await rejection(env.inTx(pvHead, (ctx) => m1().waive(ctx, view.id, 'motif', other)))).key,
      ).toBe('errors.deadlines.signature_invalid');
      const waived = await env.inTx(pvHead, (ctx) =>
        m1().waive(ctx, view.id, 'déclassement du cas (synthétique)', sig),
      );
      expect(waived.status).toBe('waived');
      expect(
        (await rejection(env.inTx(pvHead, (ctx) => m1().waive(ctx, view.id, 'motif', sig)))).code,
      ).toBe('INVALID_STATE');
      const history = await env.core.audit.history(env.core.ctx, {
        module: 'm0',
        type: 'deadline',
        id: view.id,
      });
      expect(history.at(-1)?.reason).toBe('déclassement du cas (synthétique)');
    });

    it('utilise le service d’autorisation s’il est fourni', async () => {
      const denied = new (await import('../../src/index.js')).PrismaDeadlineService({
        prisma: env.prisma,
        rules: env.rules,
        bus: env.bus,
        audit: env.core.audit,
        clock: env.clock,
        authz: {
          assert: async () => {
            throw Object.assign(new Error('FORBIDDEN'), { code: 'FORBIDDEN' });
          },
        },
      });
      const view = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput()));
      const sig = await seedSignature(env.prisma, IDS.pvHead);
      expect(
        (
          await rejection(
            env.inTx(context(IDS.pvHead, ['core.deadline.waive']), (ctx) =>
              denied.waive(ctx, view.id, 'motif', sig),
            ),
          )
        ).code,
      ).toBe('FORBIDDEN');
      expect((await rejection(denied.get(context(), view.id))).code).toBe('FORBIDDEN');
    });
  });

  it('REQ-M0-064 : recommencement — superseded et enfant liée avec ses rappels', async () => {
    const entity = m1Case();
    const parent = await env.inTx(context(), (ctx) => m1().schedule(ctx, adrInput(entity)));
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) =>
            env.service.forModule('m4').restart(ctx, parent.id, '2027-06-12', 'x'),
          ),
        )
      ).code,
    ).toBe('FORBIDDEN');
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) => m1().restart(ctx, parent.id, '2027-06-12', '')),
        )
      ).code,
    ).toBe('REASON_REQUIRED');
    const child = await env.inTx(context(), (ctx) =>
      m1().restart(ctx, parent.id, '2027-06-12', 'suivi cliniquement pertinent (synthétique)'),
    );
    expect(child.parentDeadlineId).toBe(parent.id);
    expect(child.dueAt).toBe('2027-06-28T03:59:59.000Z');
    const all = await env.service.listForEntity(entity);
    expect(all.map((d) => d.status)).toEqual(['superseded', 'open']);
    const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: child.id } });
    expect(row.ownerUserId).toBe(IDS.owner);
    expect(readSnapshot(row.ruleSnapshot).plan.reminders).toHaveLength(3);
    expect(
      (await env.outbox('core.deadline.superseded')).some(
        (e) => (e.payload as { deadlineId: string }).deadlineId === parent.id,
      ),
    ).toBe(true);
    expect(
      (
        await rejection(
          env.inTx(context(), (ctx) => m1().restart(ctx, parent.id, '2027-06-13', 'x')),
        )
      ).code,
    ).toBe('INVALID_STATE');
    expect(
      (await rejection(env.inTx(context(), (ctx) => m1().restart(ctx, child.id, 'bad', 'x')))).code,
    ).toBe('VALIDATION');
  });

  it('consultation : filtres, pagination, permission, historique', async () => {
    const reader = context(IDS.qa, ['core.deadline.read']);
    const first = await env.service.query(reader, { module: 'm1', status: ['open'] }, { limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeDefined();
    const second = await env.service.query(
      reader,
      { module: 'm1', status: ['open'] },
      { limit: 2, cursor: first.nextCursor! },
    );
    expect(second.items[0]!.id).not.toBe(first.items[1]!.id);
    for (const d of [...first.items, ...second.items]) {
      expect(d.status).toBe('open');
      expect(d.entity.module).toBe('m1');
    }
    const due = await env.service.query(reader, { dueBefore: '2027-03-03T00:00:00Z' }, {});
    expect(due.items.every((d) => d.dueAt < '2027-03-03T00:00:00Z')).toBe(true);
    const mine = await env.service.query(reader, { ownerUserId: IDS.owner }, {});
    expect(mine.items.length).toBeGreaterThan(0);
    expect((await rejection(env.service.query(context(IDS.qa, []), {}, {}))).code).toBe(
      'FORBIDDEN',
    );
    expect((await rejection(env.service.query(reader, {}, { cursor: 'nope' }))).code).toBe(
      'VALIDATION',
    );
    expect((await rejection(env.service.get(reader, 'nope' as UUID))).code).toBe('NOT_FOUND');
    expect((await rejection(env.service.get(reader, randomUUID() as UUID))).code).toBe('NOT_FOUND');
    const one = await env.service.get(reader, first.items[0]!.id);
    expect(one.id).toBe(first.items[0]!.id);
    expect(await env.service.history(reader, one.id)).toEqual([]);
  });

  it('aperçu : calcul pur et calcul détaillé d’une règle déclarée', async () => {
    const rule = env.rules.get(ADR_15D);
    expect(env.service.forModule('m1').compute(rule, { day0: '2027-06-09' }).dueAt).toBe(
      '2027-06-25T03:59:59Z',
    );
    const d = await env.service.preview(ADR_15D, { day0: '2027-06-09' });
    expect(d.countedAs).toBe('calendar_days');
    expect((await rejection(env.service.preview('M1_UNKNOWN', { day0: '2027-06-09' }))).code).toBe(
      'RULE_UNKNOWN',
    );
  });

  it('jours ouvrables : jours civils sans flag, jours ouvrables une fois le flag approuvé', async () => {
    const input = (id: UUID) => ({
      rule: 'M6_PORTAL_PROOF',
      entity: { module: 'm6' as const, type: 'transmission', id },
      day0: '2027-03-05', // vendredi
      day0Evidence: { note: 'envoi manuel (synthétique)' },
    });
    const m6 = env.service.forModule('m6');
    const civil = await env.inTx(context(), (ctx) => m6.schedule(ctx, input(randomUUID() as UUID)));
    expect(civil.dueAt).toBe('2027-03-07T04:59:59.000Z'); // samedi 23:59:59 HE
    await env.prisma.featureFlag.create({
      data: {
        key: 'deadlines.business_days.M6_PORTAL_PROOF',
        enabled: true,
        prudentDefault: false,
        descriptionKey: 'flags.deadlines.business_days',
        ownerModule: 'm0',
      },
    });
    const business = await env.inTx(context(), (ctx) =>
      m6.schedule(ctx, input(randomUUID() as UUID)),
    );
    expect(business.dueAt).toBe('2027-03-09T04:59:59.000Z'); // lundi 23:59:59 HE
    const row = await env.prisma.deadline.findUniqueOrThrow({ where: { id: business.id } });
    expect(readSnapshot(row.ruleSnapshot).flags.businessDays).toBe(true);
  });

  it('exige une transaction', async () => {
    expect((await rejection(m1().schedule(context() as never, adrInput()))).code).toBe(
      'INVALID_STATE',
    );
  });
});

describe('registre des règles', () => {
  it('charge les règles des manifestes et refuse doublons, modules et codes hors registre', () => {
    const reg = new DeadlineRuleRegistry(MANIFESTS);
    expect(reg.find(ADR_15D)?.module).toBe('m1');
    expect(reg.list().length).toBeGreaterThan(50);
    const rule = reg.get(ADR_15D);
    expect(
      () => new DeadlineRuleRegistry([...MANIFESTS, { module: 'm1', deadlineRules: [rule] }]),
    ).toThrow();
    expect(() => new DeadlineRuleRegistry([{ module: 'm4', deadlineRules: [rule] }])).toThrow();
    expect(
      () =>
        new DeadlineRuleRegistry([
          { module: 'm1', deadlineRules: [{ ...rule, code: 'M1_NOT_IN_REGISTRY' }] },
        ]),
    ).toThrow();
    expect(
      () => new DeadlineRuleRegistry([{ module: 'm1', deadlineRules: [{ ...rule, version: 0 }] }]),
    ).toThrow();
    expect(() => reg.get('M1_NOPE')).toThrow();
  });
});
