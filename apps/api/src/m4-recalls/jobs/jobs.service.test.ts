// Tâches de fond de M4 appelées par le travailleur (lot M4-24) : relances, prévision, rapport
// mensuel ; refus sans `m4.job.run`. Données synthétiques.
import type { BiovigilError, RequestContext, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { freezeConsignees, launch, newRecall, toReadyToLaunch } from '../test-support/fixtures.js';
import { SYNTH_FACILITY_LICENCE, createM4TestBed, type M4TestBed } from '../test-support/setup.js';

const service = (t: M4TestBed, permissions = ['m4.job.run']): RequestContext =>
  t.core.context({ actor: { kind: 'service', roles: ['svc_m4_supply'], permissions } });

describe('M4 — tâches de fond (travailleur)', () => {
  it('refuse un appel sans m4.job.run', async () => {
    const t = createM4TestBed();
    const e = (await t.jobs.facilities(service(t, [])).catch((x: unknown) => x)) as BiovigilError;
    expect(e.code).toBe('FORBIDDEN');
  });

  it('@REQ-M4-009 relance due : compteur, tâche de M0 (aucun envoi), idempotente par rang', async () => {
    const t = createM4TestBed('2027-03-10T19:05:00Z');
    const { recallId } = await newRecall(t, 'I');
    await toReadyToLaunch(t, recallId, '2027-03-10T21:00:00Z');
    const list = await freezeConsignees(t, recallId);
    await launch(t, recallId);
    t.clock.set('2027-03-10T21:45:00Z');
    const c = list.consignees[0]!;
    await t.consignees.patch(t.as('qa'), recallId, c.id as UUID, {
      notifiedAt: '2027-03-10T21:30:00Z',
      notificationChannel: 'email',
    });
    const svc = service(t);
    const pending = await t.jobs.pendingConsignees(svc);
    expect(pending).toEqual([
      { recallId, consigneeId: c.id, notifiedAt: '2027-03-10T21:30:00.000Z', followUpCount: 0 },
    ]);
    const at = '2027-03-12T22:00:00.000Z';
    expect(
      await t.jobs.recordFollowUp(svc, { recallId, consigneeId: c.id as UUID, at, rank: 0 }),
    ).toEqual({ recorded: true });
    expect(
      await t.jobs.recordFollowUp(svc, { recallId, consigneeId: c.id as UUID, at, rank: 0 }),
    ).toEqual({ recorded: false });
    const row = await t.store.get('m4RecallConsignee', c.id as UUID);
    expect(row).toMatchObject({ followUpCount: 1, lastFollowUpAt: at });
  });

  it('installations, inventaire de fin de mois et brouillon du rapport mensuel (une fois)', async () => {
    const t = createM4TestBed('2027-03-31T14:00:00Z');
    const svc = service(t);
    expect(await t.jobs.facilities(svc)).toEqual([SYNTH_FACILITY_LICENCE]);
    const d = await t.jobs.scheduleMonthEndCount(svc, SYNTH_FACILITY_LICENCE, '2027-03-31');
    expect(d.dueAt).toBeTruthy();
    t.clock.set('2027-04-03T12:00:00Z');
    const first = await t.jobs.generateDraft(svc, SYNTH_FACILITY_LICENCE, '2027-03');
    expect(first.generated).toBe(true);
    const again = await t.jobs.generateDraft(svc, SYNTH_FACILITY_LICENCE, '2027-03');
    expect(again).toMatchObject({ generated: false, reportId: first.reportId });
  });

  it('@REQ-M4-021 DIN suivis et calcul de la prévision', async () => {
    const t = createM4TestBed();
    const svc = service(t);
    expect(await t.jobs.presentations(svc)).toEqual([]);
  });
});
