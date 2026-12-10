// Compilation (M2-06) : tabulations, exclusions (annulés, verrouillés après le gel), cumul,
// exposition, littérature M3, refus d'un champ hors contrat (PII), HTTP. Données synthétiques.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { HttpM1AggregateClient } from '../adapters/m1/m1-client.js';
import { lockedReport, synthCase, twelveCases } from '../test-support/fixtures.js';
import { startM2TestApp } from '../test-support/http.js';
import { createM2TestBed, SYNTH } from '../test-support/setup.js';
import type { Tabulations } from './tabulate.js';

const UNAVAILABLE = {
  exposureDatasetIds: [],
  exposureUnavailableJustification: 'SYNTH : ventes non reçues (QO-65)',
};

describe('M2-06 compilation', () => {
  it('tabule l’intervalle et le cumul, exclut les cas annulés et ceux verrouillés après le gel', async () => {
    const t = createM2TestBed();
    const r = await lockedReport(t);
    twelveCases(t);
    t.m1Fake.add(
      // Annulé : exclu.
      {
        case: synthCase(100, { receivedAt: '2027-03-01T15:00:00.000Z', nullified: true }),
        substanceId: SYNTH.methylphenidate,
        lockedAt: '2027-06-01T00:00:00.000Z',
      },
      // Version verrouillée après le gel : invisible à `asOf`.
      {
        case: synthCase(101, { receivedAt: '2027-03-01T15:00:00.000Z' }),
        substanceId: SYNTH.methylphenidate,
        lockedAt: '2027-06-16T00:00:00.000Z',
      },
      // Autre substance : exclu.
      {
        case: synthCase(102, { receivedAt: '2027-03-01T15:00:00.000Z' }),
        substanceId: SYNTH.tapentadol,
        lockedAt: '2027-06-01T00:00:00.000Z',
      },
    );
    const snap = await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE);
    expect(snap.intervalCaseCount).toBe(12);
    expect(snap.cumulativeCaseCount).toBe(12);
    const full = await t.compilation.getSnapshot(
      t.as('pv_specialist'),
      r.id as UUID,
      snap.id as UUID,
    );
    const tab = full.tabulations as unknown as Tabulations;
    expect(tab.totals.interval).toEqual({ cases: 12, serious: 4, fatal: 1, canadian: 8 });
    expect(tab.lineListing).toHaveLength(12);
    expect(full.specialSituations).toEqual({ medication_error: { interval: 1, cumulative: 1 } });
    expect(full.literatureSummary).toEqual({ available: false, reason: 'm3_unavailable' });
    expect((await t.store.get('report', r.id))?.status).toBe('compiled');
    expect(t.core.events.published('safety.report.compiled')).toHaveLength(1);
  });

  it('sans cas : version MedDRA active de M1, à défaut celle de l’événement ; sinon refus', async () => {
    const none = createM2TestBed();
    const r0 = await lockedReport(none);
    const err = await none.compilation
      .compile(none.as('pv_specialist'), r0.id as UUID, UNAVAILABLE)
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.meddra_version_unknown');

    // Version active lue chez M1 (survit au redémarrage, contrairement à l'état de l'événement).
    const live = createM2TestBed(undefined, { activeMeddraVersion: async () => '29.1' });
    live.state.meddraVersion = '28.0';
    const r1 = await lockedReport(live);
    const snap = await live.compilation.compile(
      live.as('pv_specialist'),
      r1.id as UUID,
      UNAVAILABLE,
    );
    expect(snap.intervalCaseCount).toBe(0);
    expect(snap.meddraVersion).toBe('29.1');

    // M1 sans version active : dernière version annoncée par `icsr.meddra_version.activated`.
    const evt = createM2TestBed(undefined, { activeMeddraVersion: async () => undefined });
    evt.state.meddraVersion = '28.0';
    const r2 = await lockedReport(evt);
    const snap2 = await evt.compilation.compile(
      evt.as('pv_specialist'),
      r2.id as UUID,
      UNAVAILABLE,
    );
    expect(snap2.meddraVersion).toBe('28.0');
  });

  it('refuse un rapport non gelé et une exposition non validée', async () => {
    const t = createM2TestBed();
    const r = await lockedReport(t);
    twelveCases(t);
    const err = await t.compilation
      .compile(t.as('pv_specialist'), r.id as UUID, { exposureDatasetIds: [SYNTH.evidence] })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.code).toBe('NOT_FOUND');
    const noJustif = await t.compilation
      .compile(t.as('pv_specialist'), r.id as UUID, { exposureDatasetIds: [] })
      .catch((e: unknown) => e);
    expect(isBiovigilError(noJustif) && noJustif.code).toBe('VALIDATION');
  });

  it('intègre la synthèse de M3 lue au même asOf', async () => {
    const t = createM2TestBed();
    const r = await lockedReport(t);
    twelveCases(t);
    t.m3Fake.add({
      substanceId: SYNTH.methylphenidate,
      from: '2027-02-01',
      to: '2027-06-14',
      asOf: '2027-06-15T00:00:00.000Z',
      coverageOk: true,
      gaps: [],
      runs: [],
      cases: [],
      signals: [],
      findings: [
        {
          outcomeId: SYNTH.evidence,
          type: 'asr_relevant',
          citation: 'SYNTH Auteur et al., J Synth 2027',
        },
      ],
      secondaryStudies: [],
    } as never);
    const snap = await t.compilation.compile(t.as('pv_specialist'), r.id as UUID, UNAVAILABLE);
    const full = await t.compilation.getSnapshot(
      t.as('pv_specialist'),
      r.id as UUID,
      snap.id as UUID,
    );
    expect((full.literatureSummary as { available: boolean; coverageOk: boolean }).coverageOk).toBe(
      true,
    );
    expect(t.m3Fake.requests[0]?.get('asOf')).toBe(r.dataLockedAt);
  });

  it('refuse une réponse de M1 hors contrat (champ PII ajouté)', async () => {
    const bad = new HttpM1AggregateClient({
      baseUrl: 'http://m1.test',
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          asOf: '2027-06-15T04:00:00.000Z',
          receivedFrom: '2027-02-01',
          receivedTo: '2027-06-14',
          total: 1,
          items: [
            { ...synthCase(1, { receivedAt: '2027-03-01T15:00:00.000Z' }), patientInitials: 'XX' },
          ],
        }),
      }),
    });
    const err = await bad
      .fetchCases({
        receivedFrom: '2027-02-01',
        receivedTo: '2027-06-14',
        asOf: '2027-06-15T04:00:00.000Z',
      })
      .catch((e: unknown) => e);
    expect(isBiovigilError(err) && err.i18nKey).toBe('m2.errors.m1_contract_mismatch');
    expect(JSON.stringify(isBiovigilError(err) ? err.details : {})).not.toContain('XX');
  });

  it('compile par HTTP et rend l’instantané JSON', async () => {
    const t = createM2TestBed();
    const r = await lockedReport(t);
    twelveCases(t);
    const app = await startM2TestApp(t);
    try {
      const c = await app.call(
        'POST',
        `/api/v1/m2/reports/${r.id}/compile`,
        { roles: ['pv_specialist'] },
        UNAVAILABLE,
      );
      expect(c.status).toBe(201);
      const g = await app.call(
        'GET',
        `/api/v1/m2/reports/${r.id}/compilation/${c.body['id'] as string}`,
        { roles: ['read_only_auditor'] },
      );
      expect(g.status).toBe(200);
      expect(g.body['sha256']).toBe(c.body['sha256']);
      const denied = await app.call(
        'POST',
        `/api/v1/m2/reports/${r.id}/compile`,
        { roles: ['qa'] },
        UNAVAILABLE,
      );
      expect(denied.status).toBe(403);
    } finally {
      await app.close();
    }
  });
});
