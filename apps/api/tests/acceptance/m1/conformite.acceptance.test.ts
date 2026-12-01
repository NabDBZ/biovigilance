// Tableau de bord de conformité (lot M1-31) : `conformite.feature`. Données 100 % synthétiques.
import { DEFAULT_HC_PROFILE, loadHcProfileConfig } from '@biovigil/e2b';
import { describe, expect, it } from 'vitest';
import {
  computeCompliance,
  lateCause,
  type ReportableFact,
} from '../../../src/m1-icsr/dashboards/compliance.js';
import { ComplianceDashboardService } from '../../../src/m1-icsr/dashboards/dashboard.service.js';
import { hcRegistrationReadiness } from '../../../src/m1-icsr/dashboards/readiness.js';
import { FollowUpService } from '../../../src/m1-icsr/followup/followup.service.js';
import { InMemoryFollowUpStore } from '../../../src/m1-icsr/followup/store.js';
import {
  caseWithSections,
  confirmTriage,
  toTriage,
} from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const fact = (over: Partial<ReportableFact>): ReportableFact => ({
  caseNumber: 'BIO-ICSR-2027-000001',
  rule: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
  dueAt: '2027-03-20T03:59:59Z',
  status: 'met',
  day0At: '2027-03-05T15:00:00Z',
  month: '2027-03',
  source: 'spontaneous',
  ackRejected: false,
  technicalFailure: false,
  partnerDelayed: false,
  ...over,
});

describe('Tableau de bord de conformité (M1-31)', () => {
  it('@REQ-M1-035 Scénario: taux, retards par cause, délai médian, cas à J-5 et J-2', () => {
    const d = computeCompliance({
      from: '2027-03-01',
      to: '2027-03-31',
      groupBy: 'month',
      now: '2027-03-18T15:00:00Z',
      reportables: [
        fact({ submittedAt: '2027-03-15T15:00:00Z' }), // à temps, 10 j
        fact({ caseNumber: 'B', submittedAt: '2027-03-22T15:00:00Z', ackRejected: true }), // en retard (rejet)
        fact({ caseNumber: 'C', status: 'open', dueAt: '2027-03-20T03:59:59Z' }), // ouverte, J-2
        fact({ caseNumber: 'D', status: 'open', dueAt: '2027-03-22T03:59:59Z' }), // ouverte, J-5
        fact({ caseNumber: 'E', status: 'waived' }), // dérogation : exclue
      ],
      ackTotals: { '2027-03': { rejected: 1, total: 2 } },
      partnerExchanges: [
        { partnerId: 'p1', late: true },
        { partnerId: 'p1', late: false },
      ],
      openFollowUps: 2,
      pregnanciesInFollowUp: 1,
      channels: ['email', 'email', 'phone'],
      controlledSubstanceCases: 1,
      situations: ['diversion', 'overdose', 'overdose'],
    });
    expect(d.targetOnTimeRate).toBe(1);
    const g = d.groups[0]!;
    expect(g).toMatchObject({
      key: '2027-03',
      reportable: 4,
      submittedOnTime: 1,
      late: 1,
      onTimeRate: 0.5,
    });
    expect(g.ackRejectionRate).toBe(0.5);
    expect(g.medianDay0ToSubmissionDays).toBe(13.5);
    expect(d.lateCauses).toEqual([{ cause: 'ack_rejection', count: 1, lateDays: 3 }]);
    expect(d.dueSoon).toEqual({ atJ5: 2, atJ2: 1 });
    expect(d.partnerTimeliness).toEqual([{ partnerId: 'p1', exchanges: 2, late: 1 }]);
    expect(d.volumeByChannel).toEqual([
      { channel: 'email', count: 2 },
      { channel: 'phone', count: 1 },
    ]);
    expect(d.specialSituations).toEqual([
      { situation: 'diversion', count: 1 },
      { situation: 'overdose', count: 2 },
    ]);
    expect(d.byRule).toEqual([{ ruleCode: 'M1_HC_SERIOUS_DOMESTIC_ADR_15D', count: 4 }]);
    // Regroupements : produit, partenaire, règle.
    const byPartner = computeCompliance({
      from: '2027-03-01',
      to: '2027-03-31',
      groupBy: 'partner',
      now: '2027-03-18T15:00:00Z',
      reportables: [fact({ partnerId: 'rusan', submittedAt: '2027-03-10T00:00:00Z' }), fact({})],
      ackTotals: {},
      partnerExchanges: [],
      openFollowUps: 0,
      pregnanciesInFollowUp: 0,
      channels: [],
      controlledSubstanceCases: 0,
      situations: [],
    });
    expect(byPartner.groups.map((x) => x.key)).toEqual(['biomed', 'rusan']);
    expect(lateCause(fact({ technicalFailure: true }))).toBe('technical');
    expect(lateCause(fact({ partnerDelayed: true }))).toBe('partner');
    expect(lateCause(fact({}))).toBe('internal');
  });

  it('@REQ-M1-035 Scénario: indicateurs sur les cas réels, sans PII, permission exigée', async () => {
    const t = createM1TestBed();
    const followUps = new InMemoryFollowUpStore();
    const dash = new ComplianceDashboardService(t.platform, t.repo, { followUps });
    const fu = new FollowUpService(t.platform, t.cases, followUps);
    const st = await caseWithSections(t);
    await toTriage(t, st.case.id);
    await confirmTriage(t, st.case.id);
    await t.core.transactions.run(t.as('pv_head'), async (tctx) => {
      await t.repo.updateCase(tctx, {
        ...(await t.cases.requireCase(st.case.id)),
        isSerious: true,
        isUnexpectedAnySuspect: true,
      });
    });
    await fu.create(t.as('pv_specialist'), st.case.id, {
      channel: 'email',
      templateKey: 'standard',
      questionCodes: ['outcome'],
      language: 'fr',
    });
    const ctx = t.as('pv_head');
    const d = await dash.compliance(ctx, { from: '2027-03-01', to: '2027-03-31', groupBy: 'rule' });
    expect(d.groups.length).toBeGreaterThan(0);
    expect(d.groups[0]).toMatchObject({ reportable: 1, late: 0 });
    expect(d.openFollowUps).toBe(1);
    expect(d.volumeByChannel).toEqual([{ channel: 'email', count: 1 }]);
    expect(d.dueSoon.atJ5).toBe(0);
    // Le 16 mars, l'échéance (20 mars) est à J-5 ; le 18, à J-2.
    t.clock.set('2027-03-16T15:00:00Z');
    expect((await dash.compliance(ctx, { from: '2027-03-01', to: '2027-03-31' })).dueSoon).toEqual({
      atJ5: 1,
      atJ2: 0,
    });
    t.clock.set('2027-03-18T15:00:00Z');
    expect((await dash.compliance(ctx, { from: '2027-03-01', to: '2027-03-31' })).dueSoon).toEqual({
      atJ5: 1,
      atJ2: 1,
    });
    // Passé l'échéance sans soumission : en retard, cause interne.
    t.clock.set('2027-03-25T15:00:00Z');
    const late = await dash.compliance(ctx, { from: '2027-03-01', to: '2027-03-31' });
    expect(late.groups[0]).toMatchObject({ late: 1 });
    expect(late.lateCauses[0]).toMatchObject({ cause: 'internal', count: 1 });
    expect(JSON.stringify(late)).not.toContain('SYNTHCANARY');
    await expect(
      dash.compliance(t.as('employee'), { from: '2027-03-01', to: '2027-03-31' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(dash.compliance(ctx, { from: 'x', to: 'y' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('@REQ-M1-018 Scénario: l’inscription au BGRPC est un prérequis configuré', () => {
    expect(hcRegistrationReadiness(DEFAULT_HC_PROFILE)).toMatchObject({
      ready: false,
      missing: ['HC_CV_SENDER_ID', 'HC_CV_RECEIVER_ID'],
    });
    const cfg = loadHcProfileConfig({
      HC_CV_SENDER_ID: 'BIOMED-SYNTH',
      HC_CV_RECEIVER_ID: 'HC-CVP-SIM',
    });
    expect(hcRegistrationReadiness(cfg)).toEqual({
      ready: true,
      missing: [],
      format: cfg.HC_CV_FORMAT,
    });
  });
});
