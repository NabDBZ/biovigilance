// REQ-M8-001 REQ-M8-007 : API d'agrégats des modules sources (sans PII, `asOf` reproductible).
import {
  AGGREGATE_ENDPOINTS,
  aggregateIssues,
  aggregateResponseSchema,
  findAggregateEndpoint,
} from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import { M0_AGGREGATE_READERS } from '../../m0-core/aggregate/readers.js';
import { M2_AGGREGATE_READERS } from '../../m2-safety/aggregate/readers.js';
import { M3_AGGREGATE_READERS } from '../../m3-literature/aggregate/readers.js';
import { M4_AGGREGATE_READERS } from '../../m4-recalls/aggregate/readers.js';
import { M5_AGGREGATE_READERS } from '../../m5-regwatch/aggregate/readers.js';
import { M6_AGGREGATE_READERS } from '../../m6-submissions/aggregate/readers.js';
import { M7_AGGREGATE_READERS } from '../../m7-quality/aggregate/readers.js';
import { AggregateHostService, type AggregateReaders } from './host.js';

const D = (s: string) => new Date(s);
const ASOF = '2027-02-01T05:00:00.000Z';

/** Faux client : chaque délégué renvoie les lignes fournies (filtres ignorés). */
function fakeDb(data: Record<string, unknown[]>) {
  return new Proxy(
    {},
    {
      get: (_t, name: string) => ({
        findMany: async () => data[name] ?? [],
        findFirst: async () => (data[name] ?? [])[0] ?? null,
      }),
    },
  ) as never;
}

const db = fakeDb({
  deadline: [
    {
      ruleCode: 'M1_X',
      module: 'm1',
      status: 'met',
      dueAt: D('2027-01-20T12:00:00Z'),
      day0At: D('2027-01-10T12:00:00Z'),
      day0: D('2027-01-10T12:00:00Z'),
      metAt: D('2027-01-18T12:00:00Z'),
      lateByMinutes: null,
      updatedAt: D('2027-01-18T12:00:00Z'),
      ruleSnapshot: { legalBasis: 'RAD', evidenceKinds: ['submission_ack'] },
    },
    {
      ruleCode: 'M7_Y',
      module: 'm7',
      status: 'met',
      dueAt: D('2027-01-25T12:00:00Z'),
      day0At: null,
      day0: D('2027-01-10T12:00:00Z'),
      metAt: D('2027-02-10T12:00:00Z'),
      lateByMinutes: 30,
      updatedAt: D('2027-02-10T12:00:00Z'),
      ruleSnapshot: { legalBasis: 'interne', evidenceKinds: [] },
    },
  ],
  signatureStep: [],
  document: [],
  m2Signal: [
    {
      substanceId: 's1',
      status: 'closed',
      sourceType: 'literature',
      detectedAt: D('2027-01-05T12:00:00Z'),
      validatedAt: D('2027-01-06T12:00:00Z'),
      closedAt: D('2027-02-15T12:00:00Z'),
    },
  ],
  m4StockMovement: [{ qtyUnits: -10, occurredAt: D('2027-01-15T12:00:00Z'), lotId: 'l1' }],
  m4Lot: [{ id: 'l1', productPresentationId: 'p1' }],
  m6Acknowledgement: [
    {
      type: 'e2b_ack',
      ackCode: 'AR',
      receivedAt: D('2027-01-20T12:00:00Z'),
      transmission: { environment: 'production' },
    },
  ],
  m7Sop: [
    {
      family: 'PV',
      status: 'effective',
      effectiveDate: D('2026-01-01T12:00:00Z'),
      nextReviewAt: D('2027-01-15T12:00:00Z'),
    },
  ],
});

describe('REQ-M8-001 API d’agrégats : réponses conformes et sans PII', () => {
  const readersByModule: Record<string, AggregateReaders<never>> = {
    m0: M0_AGGREGATE_READERS as never,
    m2: M2_AGGREGATE_READERS as never,
    m3: M3_AGGREGATE_READERS as never,
    m4: M4_AGGREGATE_READERS as never,
    m5: M5_AGGREGATE_READERS as never,
    m6: M6_AGGREGATE_READERS as never,
    m7: M7_AGGREGATE_READERS as never,
  };

  it('chaque endpoint du catalogue a un lecteur', () => {
    for (const def of AGGREGATE_ENDPOINTS) {
      expect(readersByModule[def.module]?.[def.endpoint], def.path).toBeTypeOf('function');
    }
    for (const [m, readers] of Object.entries(readersByModule)) {
      for (const name of Object.keys(readers)) {
        expect(findAggregateEndpoint(m, name), `${m}/${name}`).toBeDefined();
      }
    }
  });

  it('toutes les réponses (base vide ou garnie) respectent le contrat commun', async () => {
    for (const empty of [true, false]) {
      for (const def of AGGREGATE_ENDPOINTS) {
        const svc = new AggregateHostService(
          def.module,
          { prisma: empty ? fakeDb({}) : db, db: empty ? fakeDb({}) : db } as never,
          // M7 attend `{ prisma }`, les autres le client directement.
          Object.fromEntries(
            Object.entries(readersByModule[def.module]!).map(([k, fn]) => [
              k,
              (ctx: { db: unknown }) =>
                fn(
                  (def.module === 'm7'
                    ? ctx
                    : { ...ctx, db: (ctx.db as { db: unknown }).db }) as never,
                ),
            ]),
          ) as never,
        );
        const res = await svc.read(def.endpoint, { asOf: ASOF });
        expect(aggregateResponseSchema.safeParse(res).success, def.path).toBe(true);
        expect(aggregateIssues(res, def), def.path).toEqual([]);
        expect(res.asOf).toBe(ASOF);
      }
    }
  });

  it('M0 : une échéance respectée après asOf est rendue ouverte (reproductibilité)', async () => {
    const svc = new AggregateHostService('m0', db, M0_AGGREGATE_READERS);
    const res = await svc.read('deadlines', { asOf: ASOF });
    const rows = res.rows.map((r) => r.dims);
    expect(rows.find((r) => r.ruleCode === 'M1_X')).toMatchObject({
      status: 'met',
      late: false,
      transmission: true,
      internal: false,
      day0ToMetHours: 192,
      metDay: '2027-01-18',
    });
    expect(rows.find((r) => r.ruleCode === 'M7_Y')).toMatchObject({
      status: 'open',
      internal: true,
      metDay: null,
    });
    // Même asOf, même réponse.
    expect(await svc.read('deadlines', { asOf: ASOF })).toEqual(res);
  });

  it('M2 : un signal fermé après asOf n’a pas de jour de fermeture', async () => {
    const svc = new AggregateHostService('m2', db, M2_AGGREGATE_READERS);
    const res = await svc.read('signals', { asOf: ASOF });
    expect(res.rows[0]!.dims).toMatchObject({
      closedDay: null,
      validated: true,
      status: 'validated',
    });
  });

  it('M4 ventes : unités par présentation et par mois', async () => {
    const svc = new AggregateHostService('m4', db, M4_AGGREGATE_READERS);
    const res = await svc.read('sales', { asOf: ASOF });
    expect(res.sumOf).toBe('units');
    expect(res.rows[0]).toMatchObject({
      dims: { presentationId: 'p1', month: '2027-01' },
      count: 1,
      sum: 10,
    });
  });

  it('M6 : accusé E2B autre que AA = négatif', async () => {
    const svc = new AggregateHostService('m6', db, M6_AGGREGATE_READERS);
    const res = await svc.read('acks', { asOf: ASOF });
    expect(res.rows[0]!.dims).toMatchObject({ negative: true, environment: 'production' });
  });

  it('M7 : PNF en vigueur dont la revue est échue', async () => {
    const svc = new AggregateHostService('m7', { prisma: db } as never, M7_AGGREGATE_READERS);
    const res = await svc.read('sops', { asOf: ASOF });
    expect(res.rows[0]!.dims).toMatchObject({ status: 'effective', reviewState: 'overdue' });
  });

  it('endpoint inconnu et asOf invalide sont refusés', async () => {
    const svc = new AggregateHostService('m0', db, M0_AGGREGATE_READERS);
    await expect(svc.read('nope', {})).rejects.toThrow();
    await expect(svc.read('deadlines', { asOf: 'hier' })).rejects.toThrow();
  });
});
