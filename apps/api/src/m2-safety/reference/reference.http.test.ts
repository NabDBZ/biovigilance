// Endpoints du référentiel et des calendriers (M2-03) par HTTP : permissions, validation,
// réponses conformes au contrat. Données synthétiques.
import { m2ReferenceDateSchema, m2ScheduleSchema } from '@biovigil/contracts/m2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startM2TestApp, type M2TestApp } from '../test-support/http.js';
import { createM2TestBed, SYNTH, type M2TestBed } from '../test-support/setup.js';

describe('M2-03 référentiel et calendriers (HTTP)', () => {
  let t: M2TestBed;
  let app: M2TestApp;
  const spec = { roles: ['pv_specialist'] };

  beforeAll(async () => {
    t = createM2TestBed('2027-01-15T15:00:00Z');
    app = await startM2TestApp(t);
  });
  afterAll(() => app?.close());

  it('enregistre l’IBD, crée un calendrier et donne l’aperçu des périodes', async () => {
    const put = await app.call('PUT', `/api/v1/m2/reference-dates/${SYNTH.methylphenidate}`, spec, {
      ibd: '1998-06-15',
      ibdSource: 'licensor',
      evidenceAttachmentId: SYNTH.evidence,
    });
    expect(put.status).toBe(200);
    expect(m2ReferenceDateSchema.parse(put.body).ibd).toBe('1998-06-15');
    const get = await app.call('GET', `/api/v1/m2/reference-dates/${SYNTH.methylphenidate}`, {
      roles: ['read_only_auditor'],
    });
    expect(get.status).toBe(200);

    const created = await app.call('POST', '/api/v1/m2/schedules', spec, {
      substanceId: SYNTH.methylphenidate,
      presentationIds: [SYNTH.din99999901],
      anchor: 'ibd',
      anchorDate: '1998-06-15',
      firstPeriodStart: '2027-02-01',
      defaultFormat: 'pbrer',
    });
    expect(created.status).toBe(201);
    const s = m2ScheduleSchema.parse(created.body);
    const periods = await app.call('GET', `/api/v1/m2/schedules/${s.id}/periods?count=2`, spec);
    expect(periods.body['periods']).toEqual([
      { index: 1, start: '2027-02-01', end: '2027-06-14' },
      { index: 2, start: '2027-06-15', end: '2028-06-14' },
    ]);
    const list = await app.call('GET', '/api/v1/m2/schedules', spec);
    expect((list.body['items'] as unknown[]).length).toBe(1);
  });

  it('refuse : justification absente si l’ancre n’est pas l’IBD ; rôle sans permission', async () => {
    const bad = await app.call('POST', '/api/v1/m2/schedules', spec, {
      substanceId: SYNTH.tapentadol,
      presentationIds: [SYNTH.din99999902],
      anchor: 'custom',
      anchorDate: '2027-01-01',
      firstPeriodStart: '2027-01-01',
      defaultFormat: 'pbrer',
    });
    expect(bad.status).toBe(400);
    const forbidden = await app.call(
      'PUT',
      `/api/v1/m2/reference-dates/${SYNTH.tapentadol}`,
      { roles: ['qa'] },
      { ibd: '2000-01-01', ibdSource: 'manual', evidenceAttachmentId: SYNTH.evidence },
    );
    expect(forbidden.status).toBe(403);
  });
});
