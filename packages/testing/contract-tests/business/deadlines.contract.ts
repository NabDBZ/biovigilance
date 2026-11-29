/**
 * Suite de contrat de `DeadlineService` (M0 §6.1, §13 « Moteur d'échéances » ; REQ-M0-064 à
 * REQ-M0-066). Le calcul attendu est celui de `@biovigil/deadlines` (`compute`).
 *
 * @packageDocumentation
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  DeadlineRuleDef,
  DeadlineService,
  DeadlineView,
  ModuleCode,
  RequestContext,
  TxClient,
  UUID,
} from '@biovigil/contracts';
import { compute } from '@biovigil/deadlines';
import { expectBiovigilError, syntheticEntity, type Setup } from './support.js';

/** Règles synthétiques que l'implémentation doit avoir enregistrées. */
export const CONTRACT_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  {
    code: 'M1_CONTRACT_TEST_15D',
    version: 1,
    module: 'm1',
    titleKey: 'testing.deadline.15d',
    legalBasis: 'test',
    day0DefinitionKey: 'testing.deadline.day0',
    computation: { kind: 'calendar_days', days: 15 },
    holidayPolicy: 'none',
    evidenceKinds: ['submission_ack', 'manual_with_document'],
  },
  {
    code: 'M2_CONTRACT_TEST_EXPLICIT',
    version: 1,
    module: 'm2',
    titleKey: 'testing.deadline.explicit',
    legalBasis: 'RAD C.01.019 (test)',
    day0DefinitionKey: 'testing.deadline.day0',
    computation: { kind: 'explicit' },
    holidayPolicy: 'none',
    evidenceKinds: ['submission_ack'],
  },
];

/** Configuration de la suite d'échéances. */
export interface DeadlineSetup {
  /**
   * Service tel que l'obtient le module propriétaire `module` (INT-03 : seul ce module planifie,
   * recommence et marque `met` ses règles). Les règles {@link CONTRACT_DEADLINE_RULES} sont
   * enregistrées.
   */
  forModule(module: ModuleCode): DeadlineService;
  /** Contexte d'un module propriétaire (transaction fournie). */
  ctx: RequestContext & { tx: TxClient };
  /** Contexte autorisé à déroger (`core.deadline.waive`). */
  waiver: RequestContext & { tx: TxClient };
  /** Signature `approved` du dérogataire sur l'échéance (instantané), exigée par `waive`. */
  approveWaiver(ctx: RequestContext, deadline: DeadlineView): Promise<UUID>;
  /** Fixe l'horloge de l'implémentation. */
  setNow(iso: string): void;
  /**
   * Exécute une passe du travailleur planifié et rend les envois effectués (libellés). Facultatif :
   * sans lui, le scénario « Rappels et escalade » est ignoré.
   */
  runScheduler?(): Promise<
    { deadlineId: string; kind: 'reminder' | 'escalation'; offsetLabel: string; level?: number }[]
  >;
}

/** Suite de contrat de `DeadlineService`. */
export function deadlineServiceContract(name: string, setup: Setup<DeadlineSetup>): void {
  describe(`${name} — contrat DeadlineService (M0 §6.1)`, () => {
    let s: DeadlineSetup;
    let m1: DeadlineService;
    let m2: DeadlineService;
    const r15 = CONTRACT_DEADLINE_RULES[0] as DeadlineRuleDef;
    const rExplicit = CONTRACT_DEADLINE_RULES[1] as DeadlineRuleDef;
    beforeEach(async () => {
      s = await setup();
      m1 = s.forModule('m1');
      m2 = s.forModule('m2');
      s.setNow('2027-06-09T14:00:00Z');
    });

    it('@REQ-M0-064 schedule : échéance = compute (jour 0 + 15 j, 23:59:59 HE), idempotent', async () => {
      const entity = syntheticEntity();
      const a = await m1.schedule(s.ctx, { rule: r15.code, entity, day0: '2027-06-09' });
      // Même instant que `compute` (la sérialisation ISO peut porter ou non les millisecondes).
      expect(Date.parse(a.dueAt)).toBe(Date.parse(compute(r15, { day0: '2027-06-09' }).dueAt));
      expect(Date.parse(a.dueAt)).toBe(Date.parse('2027-06-25T03:59:59Z'));
      expect(a.status).toBe('open');
      expect(a.ruleVersion).toBe(1);
      const b = await m1.schedule(s.ctx, { rule: r15.code, entity, day0: '2027-06-09' });
      expect(b.id).toBe(a.id);
      expect(await m1.listForEntity(entity)).toHaveLength(1);
    });

    it('règle inconnue : RULE_UNKNOWN', async () => {
      await expectBiovigilError(
        m1.schedule(s.ctx, {
          rule: 'M1_UNKNOWN_RULE',
          entity: syntheticEntity(),
          day0: '2027-06-09',
        }),
        'RULE_UNKNOWN',
      );
    });

    it('@REQ-M0-066 explicit : la date de la lettre', async () => {
      const v = await m2.schedule(s.ctx, {
        rule: rExplicit.code,
        entity: syntheticEntity('m2'),
        day0: '2027-06-09',
        dueAt: '2027-07-15T20:00:00Z',
      });
      expect(Date.parse(v.dueAt)).toBe(Date.parse('2027-07-15T20:00:00Z'));
    });

    it('markMet : preuve d’un type déclaré ; manual_with_document exige une pièce', async () => {
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      await expectBiovigilError(
        m1.markMet(s.ctx, v.id, { kind: 'entity_state', ref: 'x' }),
        'VALIDATION',
      );
      await expectBiovigilError(
        m1.markMet(s.ctx, v.id, { kind: 'manual_with_document', ref: 'x' }),
        'VALIDATION',
      );
      const met = await m1.markMet(s.ctx, v.id, { kind: 'submission_ack', ref: 'ACK-SYNTH-1' });
      expect(met.status).toBe('met');
      expect(met.metAt).toBeDefined();
      await expectBiovigilError(
        m1.markMet(s.ctx, v.id, { kind: 'submission_ack', ref: 'ACK-2' }),
        'INVALID_STATE',
      );
    });

    it('markMet en retard : statut missed et retard en minutes', async () => {
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      s.setNow('2027-06-25T05:00:59Z');
      const late = await m1.markMet(s.ctx, v.id, { kind: 'submission_ack', ref: 'ACK-LATE' });
      expect(late.status).toBe('missed');
      expect(late.lateByMinutes).toBe(61);
    });

    it('@REQ-M0-064 notAfter : l’échéance calculée est plafonnée, comme compute', async () => {
      const notAfter = '2027-06-20T12:00:00Z';
      const capped = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
        notAfter,
      });
      expect(Date.parse(capped.dueAt)).toBe(
        Date.parse(compute(r15, { day0: '2027-06-09', notAfter }).dueAt),
      );
      expect(Date.parse(capped.dueAt)).toBe(Date.parse(notAfter));
      // Un plafond postérieur à l'échéance calculée est sans effet.
      const loose = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
        notAfter: '2027-07-31T12:00:00Z',
      });
      expect(Date.parse(loose.dueAt)).toBe(Date.parse('2027-06-25T03:59:59Z'));
    });

    it('INT-03 markMet : metAt = instant de la preuve ; retard calculé sur metAt', async () => {
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      s.setNow('2027-06-28T14:00:00Z'); // appel après l'échéance
      // Réception officielle avant l'échéance : respectée à temps, même si l'appel est tardif.
      const onTime = await m1.markMet(s.ctx, v.id, {
        kind: 'submission_ack',
        ref: 'ACK-SYNTH-METAT',
        metAt: '2027-06-24T15:00:00Z',
      });
      expect(onTime.status).toBe('met');
      expect(Date.parse(onTime.metAt ?? '')).toBe(Date.parse('2027-06-24T15:00:00Z'));
      expect(onTime.lateByMinutes).toBeUndefined();

      const w = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      const late = await m1.markMet(s.ctx, w.id, {
        kind: 'submission_ack',
        ref: 'ACK-SYNTH-METAT-LATE',
        metAt: '2027-06-25T05:00:59Z',
      });
      expect(late.status).toBe('missed');
      expect(late.lateByMinutes).toBe(61);
    });

    it('INT-03 markMet : metAt futur ou antérieur au jour 0 refusé', async () => {
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      await expectBiovigilError(
        m1.markMet(s.ctx, v.id, {
          kind: 'submission_ack',
          ref: 'ACK-FUTUR',
          metAt: '2027-06-10T14:00:00Z',
        }),
        'VALIDATION',
      );
      // 2027-06-09 00:00 HAE = 04:00Z : 03:59Z est la veille du jour 0.
      await expectBiovigilError(
        m1.markMet(s.ctx, v.id, {
          kind: 'submission_ack',
          ref: 'ACK-AVANT',
          metAt: '2027-06-09T03:59:00Z',
        }),
        'VALIDATION',
      );
      const met = await m1.markMet(s.ctx, v.id, {
        kind: 'submission_ack',
        ref: 'ACK-JOUR0',
        metAt: '2027-06-09T04:00:00Z',
      });
      expect(met.status).toBe('met');
    });

    it('@REQ-M0-064 restart : superseded + enfant lié avec le nouveau jour 0', async () => {
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      await expectBiovigilError(m1.restart(s.ctx, v.id, '2027-06-12', ''), 'REASON_REQUIRED');
      const child = await m1.restart(s.ctx, v.id, '2027-06-12', 'Suivi significatif');
      expect(child.parentDeadlineId).toBe(v.id);
      expect(child.day0).toBe('2027-06-12');
      expect(child.status).toBe('open');
      const all = await m1.listForEntity(v.entity);
      expect(all.find((x) => x.id === v.id)?.status).toBe('superseded');
    });

    it('waive : justification et signature `approved` obligatoires ; statut waived', async () => {
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      const sig = await s.approveWaiver(s.waiver, v);
      await expectBiovigilError(m1.waive(s.waiver, v.id, ' ', sig), 'REASON_REQUIRED');
      await expectBiovigilError(
        m1.waive(s.waiver, v.id, 'Sans signature', '0190a000-0000-7000-8000-0000000000aa' as UUID),
        'VALIDATION',
      );
      await expectBiovigilError(m1.waive(s.ctx, v.id, 'Sans permission', sig), 'FORBIDDEN');
      const w = await m1.waive(s.waiver, v.id, 'Rétrogradation justifiée', sig);
      expect(w.status).toBe('waived');
      await expectBiovigilError(
        m1.markMet(s.ctx, v.id, { kind: 'submission_ack', ref: 'ACK' }),
        'INVALID_STATE',
      );
    });

    it('INT-03 : seul le module propriétaire planifie, recommence et marque `met`', async () => {
      const entity = syntheticEntity();
      await expectBiovigilError(
        m2.schedule(s.ctx, { rule: r15.code, entity, day0: '2027-06-09' }),
        'FORBIDDEN',
      );
      const v = await m1.schedule(s.ctx, { rule: r15.code, entity, day0: '2027-06-09' });
      await expectBiovigilError(
        m2.markMet(s.ctx, v.id, { kind: 'submission_ack', ref: 'ACK' }),
        'FORBIDDEN',
      );
      await expectBiovigilError(m2.restart(s.ctx, v.id, '2027-06-10', 'Autre module'), 'FORBIDDEN');
      expect((await m1.markMet(s.ctx, v.id, { kind: 'submission_ack', ref: 'ACK' })).status).toBe(
        'met',
      );
    });

    it('@REQ-M0-065 compute : fonction pure identique à @biovigil/deadlines', () => {
      const input = { day0: '2027-03-01' };
      expect(m1.compute(r15, input)).toEqual(compute(r15, input));
      expect(m1.compute(r15, input).dueAt).toBe(m1.compute(r15, input).dueAt);
    });

    it('query : filtre par statut et par échéance', async () => {
      const a = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      const b = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-07-09',
      });
      s.setNow('2027-07-10T14:00:00Z'); // metAt jamais antérieur au jour 0 (INT-03)
      await m1.markMet(s.ctx, b.id, { kind: 'submission_ack', ref: 'ACK' });
      const open = await m1.query(s.ctx, { status: ['open'] }, { limit: 50 });
      expect(open.items.map((x) => x.id)).toContain(a.id);
      expect(open.items.map((x) => x.id)).not.toContain(b.id);
      const soon = await m1.query(s.ctx, { dueBefore: '2027-07-01T00:00:00Z' }, {});
      expect(soon.items.map((x) => x.id)).toEqual(expect.arrayContaining([a.id]));
      expect(soon.items.map((x) => x.id)).not.toContain(b.id);
    });

    it('@REQ-M0-064 rappels et escalade : J-5, J-2, puis missed ; envoyés une seule fois', async () => {
      if (!s.runScheduler) return;
      const v = await m1.schedule(s.ctx, {
        rule: r15.code,
        entity: syntheticEntity(),
        day0: '2027-06-09',
      });
      s.setNow('2027-06-19T12:00:00Z'); // J-5 08:00 HAE
      expect(
        (await s.runScheduler()).filter((d) => d.deadlineId === v.id).map((d) => d.offsetLabel),
      ).toEqual(['J-5']);
      expect((await s.runScheduler()).filter((d) => d.deadlineId === v.id)).toEqual([]);
      s.setNow('2027-06-22T12:00:00Z'); // J-2 : rappel + escalade niveau 1
      const j2 = (await s.runScheduler()).filter((d) => d.deadlineId === v.id);
      expect(j2.map((d) => `${d.kind}:${d.offsetLabel}`)).toEqual([
        'reminder:J-2',
        'escalation:J-2',
      ]);
      s.setNow('2027-06-25T04:00:00Z'); // après l'échéance
      const due = (await s.runScheduler()).filter((d) => d.deadlineId === v.id);
      expect(due.map((d) => `${d.kind}:${d.offsetLabel}`)).toEqual([
        'reminder:J0',
        'escalation:J0',
      ]);
      const after = (await m1.listForEntity(v.entity))[0];
      expect(after?.status).toBe('missed');
      expect(after?.escalationLevel).toBe(2);
    });
  });
}
