// Tableau de bord, indicateurs (jeu fixe) et paquet d'inspection (M2-21). Données synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import {
  m2DashboardSchema,
  m2InspectionPackageSchema,
  m2KpiResponseSchema,
} from '@biovigil/contracts/m2';
import { describe, expect, it } from 'vitest';
import { SYNTH, createM2TestBed } from '../test-support/setup.js';
import { seedAuthority } from '../test-support/search-records.js';
import { detectedSignal, validateSignal } from '../test-support/signals.js';

describe('M2-21 tableau de bord, indicateurs et paquet d’inspection', () => {
  it('dossiers : état, échéance (compte à rebours), responsable et prochaine action', async () => {
    const t = createM2TestBed('2027-03-12T15:00:00Z');
    const fda = await seedAuthority(t, 'FDA', { country: 'US' });
    const fa = await t.foreignActions.create(t.as('pv_specialist'), {
      authorityId: fda.id,
      part: 'A',
      actionType: 'risk_communication',
      title: 'SYNTH : communication de sécurité oxycodone',
      country: 'US',
      substanceId: SYNTH.oxycodone,
      awarenessAt: '2027-03-12T15:00:00Z',
      awarenessSource: 'watch_run',
    });
    await detectedSignal(t);
    const d = m2DashboardSchema.parse(await t.dashboard.dashboard(t.as('pv_head')));
    expect(d.counters).toMatchObject({ foreignActionsOpen: 1, signalsOpen: 1, deadlinesMissed: 0 });
    expect(d.dossiers[0]).toMatchObject({
      kind: 'foreign_action',
      id: fa.id,
      status: 'detected',
      rule: 'M2_HC_FOREIGN_ACTION_72H',
      hourly: true,
      ownerRole: 'pv_specialist',
      nextAction: 'triage',
    });
    expect(Date.parse(d.dossiers[0]!.dueAt!)).toBe(Date.parse('2027-03-15T15:00:00Z'));
    expect(d.dossiers[1]).toMatchObject({
      kind: 'signal',
      nextAction: 'validate_signal',
      hourly: false,
    });
    const ro = await t.dashboard.dashboard(t.as('employee')).catch((e: unknown) => e);
    expect(isBiovigilError(ro) && ro.code).toBe('FORBIDDEN');
  });

  it('indicateurs vérifiés sur un jeu fixe', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    const late = await detectedSignal(t);
    t.clock.set(new Date('2027-03-10T15:00:00Z'));
    await validateSignal(t, late);
    await detectedSignal(t);
    t.clock.set(new Date('2027-04-20T15:00:00Z'));
    const k = m2KpiResponseSchema.parse(
      await t.dashboard.kpis(t.as('qa'), { from: '2027-03-01', to: '2027-03-31' }),
    );
    const by = Object.fromEntries(k.kpis.map((x) => [x.code, x]));
    expect(by['signals_validated_within_30d']).toMatchObject({
      numerator: 1,
      denominator: 2,
      rate: 0.5,
    });
    expect(by['signals_open_mean_age_days']).toMatchObject({
      numerator: 50 + 41,
      denominator: 2,
      rate: null,
    });
    expect(by['schedule_gaps']).toMatchObject({ numerator: 0 });
    expect(by['foreign_actions_out_of_scope']).toMatchObject({ numerator: 0, denominator: 0 });
  });

  it('@REQ-M2-012 @REQ-M2-013 paquet d’inspection : index horodaté relu depuis l’audit', async () => {
    const t = createM2TestBed('2027-03-01T15:00:00Z');
    await detectedSignal(t);
    const { jobId } = await t.inspection.generate(t.as('qa'), {
      from: '2027-03-01',
      to: '2027-03-31',
    });
    const pkg = m2InspectionPackageSchema.parse(await t.inspection.get(t.as('qa'), jobId as UUID));
    expect(pkg).toMatchObject({
      status: 'index_only',
      items: [expect.objectContaining({ kind: 'signal' })],
    });
    expect(
      (await t.platform.documents.get(t.as('qa'), pkg.indexDocumentId as UUID)).title,
    ).toContain('TPL-M2-INSPECTION-INDEX');
    expect(t.core.events.published('safety.inspection_package.generated')).toHaveLength(1);
    const denied = await t.inspection
      .generate(t.as('pv_specialist'), { from: '2027-03-01', to: '2027-03-31' })
      .catch((e: unknown) => e);
    expect(isBiovigilError(denied) && denied.code).toBe('FORBIDDEN');
  });
});
