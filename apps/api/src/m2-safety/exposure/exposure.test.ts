// Jeux d'exposition (M2-05) : calcul en patients-années sur 3 cas vérifiés à la main, exposition
// « non disponible » (QO-65), refus des CSV non conformes, validation et HTTP. Données fictives.
import { isBiovigilError, type UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { startM2TestApp } from '../test-support/http.js';
import { createM2TestBed, SYNTH, type M2TestBed } from '../test-support/setup.js';
import { computeExposure, parseExposureCsv } from './exposure.service.js';

const PERIOD = { start: '2027-01-01', end: '2027-12-31' };

async function upload(t: M2TestBed, csv: string): Promise<UUID> {
  const f = await t.core.storage.put(t.as('pv_specialist'), {
    bytes: new TextEncoder().encode(csv),
    mime: 'text/csv',
    filename: 'exposure_import_v1.csv',
  });
  return f.fileId;
}

const body = (fileId: UUID, extra: Record<string, unknown> = {}) => ({
  fileId,
  substanceId: SYNTH.methylphenidate,
  presentationIds: [SYNTH.din99999901],
  periodStart: PERIOD.start,
  periodEnd: PERIOD.end,
  region: 'CA',
  source: 'erp_sales',
  method: 'patient_years_from_ddd',
  assumptions: 'SYNTH : unités vendues × teneur ÷ DDD OMS ÷ 365,25 ; observance supposée totale.',
  ...extra,
});

describe('M2-05 jeux d’exposition', () => {
  it('REQ-M2-034 : patients-années, cas 1 — 36 525 comprimés de 10 mg, DDD 30 mg', () => {
    // 36 525 × 10 / 30 / 365,25 = 33,333 patients-années
    const rows = parseExposureCsv('din,month,units\n99999901,2027-01,36525\n', PERIOD);
    expect(
      computeExposure(rows, 'patient_years_from_ddd', { dddValue: '30', strengthPerUnit: '10' }),
    ).toEqual({
      unitsSold: '36525.000',
      patientYears: '33.333',
      patients: null,
      prescriptions: null,
    });
  });

  it('REQ-M2-034 : patients-années, cas 2 — deux DIN sur plusieurs mois (séparateur ;)', () => {
    // (1 000 + 2 000 + 3 000) × 54 / 54 / 365,25 = 16,427 patients-années
    const csv =
      'din;month;units\n99999901;2027-01;1000\n99999901;2027-02;2000\n99999902;2027-03;3000\n';
    const m = computeExposure(parseExposureCsv(csv, PERIOD), 'patient_years_from_ddd', {
      dddValue: '54',
      strengthPerUnit: '54',
    });
    expect(m.patientYears).toBe('16.427');
    expect(m.unitsSold).toBe('6000.000');
  });

  it('REQ-M2-034 : patients-années, cas 3 — teneur décimale (0,5 mg), DDD 1,5 mg', () => {
    // 1 095 750 × 0,5 / 1,5 / 365,25 = 1 000,000 patients-années
    const rows = parseExposureCsv('din,month,units\n99999901,2027-06,1095750\n', PERIOD);
    expect(
      computeExposure(rows, 'patient_years_from_ddd', { dddValue: '1.5', strengthPerUnit: '0.5' })
        .patientYears,
    ).toBe('1000.000');
  });

  it('QO-65 : exposition « non disponible » si la DDD ou un compte manque', () => {
    const rows = parseExposureCsv('din,month,units,patients\n99999901,2027-01,10,\n', PERIOD);
    expect(
      computeExposure(rows, 'patient_years_from_ddd', { strengthPerUnit: '10' }).patientYears,
    ).toBeNull();
    expect(computeExposure(rows, 'patients', {}).patients).toBeNull();
    const withPatients = parseExposureCsv(
      'din,month,units,patients\n99999901,2027-01,10,4\n',
      PERIOD,
    );
    expect(computeExposure(withPatients, 'patients', {}).patients).toBe(4);
  });

  it('refuse un CSV non conforme (colonne inconnue, mois hors période, DIN mal formé)', () => {
    const code = (csv: string) => {
      try {
        parseExposureCsv(csv, PERIOD);
        return 'ok';
      } catch (e) {
        return isBiovigilError(e) ? e.i18nKey : 'other';
      }
    };
    expect(code('din,month,units,patient_name\n99999901,2027-01,1,x\n')).toBe(
      'm2.errors.exposure_csv_header',
    );
    expect(code('din,month,units\n99999901,2028-01,1\n')).toBe('m2.errors.exposure_csv_rows');
    expect(code('din,month,units\n123,2027-01,1\n')).toBe('m2.errors.exposure_csv_rows');
    expect(code('din,month,units\n')).toBe('m2.errors.exposure_csv_empty');
  });

  it('importe (méthode et limites obligatoires), audite, puis le pv_head valide (HTTP)', async () => {
    const t = createM2TestBed('2028-01-10T15:00:00Z');
    const fileId = await upload(t, 'din,month,units\n99999901,2027-01,36525\n');
    const app = await startM2TestApp(t);
    try {
      const noAssumptions = await app.call(
        'POST',
        '/api/v1/m2/exposure-datasets',
        { roles: ['pv_specialist'] },
        {
          ...body(fileId),
          assumptions: '',
        },
      );
      expect(noAssumptions.status).toBe(400);
      const created = await app.call(
        'POST',
        '/api/v1/m2/exposure-datasets',
        { roles: ['pv_specialist'] },
        body(fileId, { dddValue: '30', dddUnit: 'mg', strengthPerUnit: '10' }),
      );
      expect(created.status).toBe(201);
      expect(created.body['patientYears']).toBe('33.333');
      const id = created.body['id'] as string;
      const denied = await app.call('POST', `/api/v1/m2/exposure-datasets/${id}/validate`, {
        roles: ['pv_specialist'],
      });
      expect(denied.status).toBe(403);
      const ok = await app.call('POST', `/api/v1/m2/exposure-datasets/${id}/validate`, {
        roles: ['pv_head'],
      });
      expect(ok.status).toBe(201);
      expect(ok.body['validatedAt']).toBe('2028-01-10T15:00:00.000Z');
      const tpl = await fetch(`${app.url}/api/v1/m2/exposure-datasets/template.csv`, {
        headers: { 'x-test-actor': JSON.stringify({ roles: ['pv_specialist'] }) },
      });
      expect((await tpl.text()).startsWith('din,month,units')).toBe(true);
    } finally {
      await app.close();
    }
  });
});
