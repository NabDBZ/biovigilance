// Mode dégradé (lot M1-37) : `mode-degrade.feature`. Exercice simulé, données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { FallbackService } from '../../../src/m1-icsr/fallback/fallback.service.js';
import { InMemoryFallbackStore } from '../../../src/m1-icsr/fallback/store.js';
import { containsCanary } from '../../../src/m1-icsr/test-support/canary.js';
import {
  FULL_DESCRIPTORS,
  caseWithSections,
  criteriaAt,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

function bed() {
  const t = createM1TestBed('2027-03-08T15:00:00Z');
  return {
    t,
    svc: new FallbackService(t.platform, t.intakes, t.cases, new InMemoryFallbackStore()),
  };
}

describe('Mode dégradé (M1-37)', () => {
  it('@REQ-M1-022 Scénario: exercice simulé — date réelle conservée, CIOMS consigné, rapport', async () => {
    const { t, svc } = bed();
    const head = t.as('pv_head');
    const ep = await svc.declare(head, {
      reason: 'SYNTH exercice trimestriel',
      startedAt: '2027-03-05T09:00:00Z',
      drill: true,
    });
    expect(ep.drill).toBe(true);
    await expect(svc.declare(head, { reason: 'SYNTH second' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    const ctx = t.as('pv_specialist');
    // Signalements reçus par télécopie le 5 et le 6 mars, saisis le 8 mars.
    const a = await svc.recordPaperIntake(ctx, ep.id, {
      receivedAt: '2027-03-05T14:00:00Z',
      channel: 'fax',
      summary: 'SYNTHCANARY télécopie : somnolence après la prise',
    });
    await svc.recordPaperIntake(ctx, ep.id, {
      receivedAt: '2027-03-06T10:00:00Z',
      channel: 'mail',
      summary: 'SYNTHCANARY lettre',
    });
    const intake = await t.intakes.require(a.id);
    expect(Date.parse(intake.receivedAt)).toBe(Date.parse('2027-03-05T14:00:00Z'));
    expect(a.enteredAt).toBe('2027-03-08T15:00:00.000Z');
    // Validité : le jour 0 est la date réelle de réception, pas la saisie.
    const v = await t.intakes.checkValidity(ctx, a.id, {
      criteria: criteriaAt('2027-03-05T14:00:00Z'),
      descriptors: FULL_DESCRIPTORS,
    });
    expect(v).toMatchObject({ status: 'valid', day0At: '2027-03-05T14:00:00.000Z' });
    // Envoi CIOMS consigné pour un cas existant.
    const st = await caseWithSections(t);
    const sent = await svc.recordCiomsSent(t.as('pv_head'), ep.id, st.case.id, {
      sentAt: '2027-03-07T12:00:00Z',
      channel: 'fax',
      trackingRef: 'SYNTH-FAX-001',
    });
    expect(sent.kind).toBe('cioms_sent');
    const tasks = await t.biz.tasks.myQueue(t.as('pv_head'), { page: { limit: 50 } } as never);
    expect(JSON.stringify(tasks)).toContain('m1.fallback_reconcile');
    const state = await svc.state(ctx);
    expect(state.open?.id).toBe(ep.id);
    expect(state.entries).toHaveLength(3);
    const report = await svc.close(head, ep.id);
    expect(report).toMatchObject({ paperIntakes: 2, ciomsSent: 1, pendingValidation: 2 });
    expect(report.maxEntryDelayHours).toBe(73);
    expect((await svc.state(ctx)).open).toBeNull();
    await expect(svc.close(head, ep.id)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    // Audit de la saisie : date réelle et date de saisie ; aucune PII.
    const audits = t.core.audit.all().filter((x) => x.reason === 'degraded_mode_entry');
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits[0]?.metadata)).toContain('entryDelayHours');
    expect(containsCanary(t.core.audit.all())).toBe(false);
    expect(containsCanary(t.core.events.published())).toBe(false);
  });

  it('@REQ-M1-022 Scénario: garde-fous de la saisie a posteriori', async () => {
    const { t, svc } = bed();
    const ep = await svc.declare(t.as('pv_head'), {
      reason: 'SYNTH panne',
      startedAt: '2027-03-05T09:00:00Z',
    });
    const ctx = t.as('pv_specialist');
    await expect(
      svc.recordPaperIntake(ctx, ep.id, {
        receivedAt: '2027-03-04T09:00:00Z',
        channel: 'fax',
        summary: 'SYNTH',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      svc.recordPaperIntake(ctx, ep.id, {
        receivedAt: '2027-03-09T09:00:00Z',
        channel: 'fax',
        summary: 'SYNTH',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      svc.recordPaperIntake(t.as('employee'), ep.id, {
        receivedAt: '2027-03-06T09:00:00Z',
        channel: 'fax',
        summary: 'SYNTH',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(svc.declare(t.as('pv_specialist'), { reason: 'x' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(svc.declare(t.as('pv_head'), { reason: ' ' })).rejects.toMatchObject({
      code: 'REASON_REQUIRED',
    });
  });
});
