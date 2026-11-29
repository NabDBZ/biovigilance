// Poste de travail PV (lot M1-20) : `poste-de-travail.feature`. Contrôleur REST des cas sur le
// banc d'essai en mémoire de M1. Données 100 % synthétiques (préfixe SYNTH).
import 'reflect-metadata';
import type { RequestContext } from '@biovigil/contracts';
import {
  caseListResultSchema,
  caseWorkspaceSchema,
  intakeViewSchema,
} from '@biovigil/contracts/m1';
import { attachRequestContext } from '@biovigil/identity/guard';
import { describe, expect, it } from 'vitest';
import { CasesController } from '../../../src/m1-icsr/cases/cases.controller.js';
import { SubmissionController } from '../../../src/m1-icsr/submission/submission.controller.js';
import {
  caseWithSections,
  confirmTriage,
  toTriage,
  validIntake,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed, type M1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

function req(ctx: RequestContext) {
  const r = {};
  attachRequestContext(r, {
    correlationId: ctx.correlationId,
    locale: ctx.locale,
    receivedAt: '2027-03-04T15:00:00.000Z' as never,
    actor: ctx.actor,
  });
  return r;
}

const controller = (t: M1TestBed) =>
  new CasesController(t.platform, t.repo, t.intakes, t.cases, t.triage);

describe('Poste de travail PV (M1-20)', () => {
  it('@REQ-M1-002 @REQ-M1-034 Scénario: La boîte de réception affiche le compte à rebours du jour 0 + 15 jours', async () => {
    const t = createM1TestBed();
    await t.intakes.submit(t.as('employee'), {
      channel: 'email',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTHCANARY texte libre',
    });
    const out = (await controller(t).listIntakes({}, req(t.as('pv_specialist')))) as {
      items: unknown[];
    };
    expect(out.items).toHaveLength(1);
    const view = intakeViewSchema.parse(out.items[0]);
    // 15 jours civils, fin de journée HE (le jour 0 ne compte pas).
    expect(view.dueAt).toBe('2027-03-20T03:59:59Z');
    expect(view.summaryFree).toEqual({ masked: true });
    expect(JSON.stringify(out)).not.toContain('SYNTHCANARY');
  });

  it('@REQ-M1-002 @REQ-M1-032 Scénario: La fiche du cas affiche l’état, l’échéance, le responsable et la prochaine action', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    const c = controller(t);
    const before = caseListResultSchema.parse(await c.list({}, req(t.as('pv_specialist'))));
    expect(before.items[0]).toMatchObject({
      status: 'data_entry',
      ownerRole: 'pv_specialist',
      nextAction: 'complete_data_entry',
    });
    await toTriage(t, st.case.id);
    await confirmTriage(t, st.case.id);
    await t.cases.transition(t.as('medical_reviewer'), st.case.id, 1, 'medical_review');
    const list = caseListResultSchema.parse(await c.list({}, req(t.as('pv_specialist'))));
    expect(list.items[0]).toMatchObject({
      status: 'medical_review',
      ownerRole: 'medical_reviewer',
      nextAction: 'sign_review',
    });
    expect(list.items[0]?.deadline?.rule).toBe('M1_HC_SERIOUS_DOMESTIC_ADR_15D');
    const view = caseWorkspaceSchema.parse(
      await c.get({ id: st.case.id }, {}, req(t.as('pv_specialist'))),
    );
    expect(view.unmasked).toBe(false);
    expect(view.nearestDeadline?.dueAt).toBeDefined();
    const json = JSON.stringify(view.sections);
    expect(json).not.toContain('SYNTHCANARY');
    expect(json).toContain('"masked":true');
  });

  it('@REQ-M1-032 Scénario: Le démasquage des PII exige un motif codé, une permission et laisse une trace d’audit', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    const c = controller(t);
    await expect(
      c.get({ id: st.case.id }, { unmask: 'motif libre' }, req(t.as('pv_specialist'))),
    ).rejects.toBeDefined();
    await expect(
      c.get({ id: st.case.id }, { unmask: 'curiosity' }, req(t.as('pv_specialist'))),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    // Un employé sans `m1.pii.unmask` est refusé.
    await expect(
      c.get({ id: st.case.id }, { unmask: 'medical_assessment' }, req(t.as('employee'))),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const view = caseWorkspaceSchema.parse(
      await c.get(
        { id: st.case.id },
        { unmask: 'medical_assessment' },
        req(t.as('medical_reviewer')),
      ),
    );
    expect(view.unmasked).toBe(true);
    expect(view.unmaskReason).toBe('medical_assessment');
    expect(JSON.stringify(view.sections)).toContain('SYNTHCANARY Nom');
    const audits = t.core.audit
      .all()
      .filter((e) => e.action === 'view_pii' && e.entityId === st.case.id);
    expect(audits.some((e) => JSON.stringify(e.metadata).includes('medical_assessment'))).toBe(
      true,
    );
  });

  it('@REQ-M1-039 Scénario: Le suivi des accusés liste les messages E2B', async () => {
    const t = createM1TestBed();
    await validIntake(t);
    const service = {
      list: async () => [],
    } as unknown as ConstructorParameters<typeof SubmissionController>[0];
    const out = await new SubmissionController(service).listAll(
      { status: 'sent' },
      req(t.as('pv_specialist')),
    );
    expect(out).toEqual({ items: [] });
  });
});
