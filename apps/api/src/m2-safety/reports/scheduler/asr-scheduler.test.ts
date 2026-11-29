// Planificateur des RSA (M2-04) : création anticipée idempotente, gel refusé avant la DLP,
// événements, DIN annulés. Données synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { approveSchedule, scheduleFor } from '../../test-support/fixtures.js';
import { startM2TestApp } from '../../test-support/http.js';
import { createM2TestBed, SYNTH } from '../../test-support/setup.js';

describe('M2-04 planificateur des RSA', () => {
  it('crée un an à l’avance, sans doublon, avec l’échéance de DLP et l’événement', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    const s = await scheduleFor(t);
    await approveSchedule(t, s.id as UUID);
    expect(
      (await t.store.find('report', { scheduleId: s.id })).map((r) => [r.number, r.periodEnd]),
    ).toEqual([['BIO-ASR-2027-0001', '2027-06-14']]);
    expect((await t.scheduler.tick(t.system())).created).toBe(0);
    const events = t.core.events.published().map((e) => e.name);
    expect(events).toContain('safety.report.scheduled');
  });

  it('refuse le gel avant la fin de la DLP ; le pv_head gèle ensuite (HTTP)', async () => {
    const t = createM2TestBed('2027-06-14T20:00:00Z');
    const s = await scheduleFor(t);
    await approveSchedule(t, s.id as UUID);
    const [r] = await t.store.find('report', { scheduleId: s.id });
    const err = await t.scheduler.lock(t.as('pv_head'), r!.id as UUID).catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.dlp_not_reached');
    t.clock.set(new Date('2027-06-15T12:00:00Z'));
    const app = await startM2TestApp(t);
    try {
      const denied = await app.call('POST', `/api/v1/m2/reports/${r!.id}/lock`, {
        roles: ['pv_specialist'],
      });
      expect(denied.status).toBe(403);
      const ok = await app.call('POST', `/api/v1/m2/reports/${r!.id}/lock`, { roles: ['pv_head'] });
      expect(ok.status).toBe(201);
      expect(ok.body['status']).toBe('data_locked');
    } finally {
      await app.close();
    }
    expect(t.core.events.published().map((e) => e.name)).toContain('safety.report.data_locked');
  });

  it('ne crée plus de rapport quand tous les DIN du calendrier sont annulés', async () => {
    const t = createM2TestBed('2027-01-15T15:00:00Z');
    const s = await scheduleFor(t);
    await approveSchedule(t, s.id as UUID);
    await t.core.transaction(t.system(), (tctx) =>
      t.scheduler.onDinStatusChanged(tctx, {
        presentationId: SYNTH.din99999901,
        from: 'marketed',
        to: 'cancelled',
      }),
    );
    t.clock.set(new Date('2028-01-15T15:00:00Z'));
    expect((await t.scheduler.tick(t.system())).created).toBe(0);
  });
});
