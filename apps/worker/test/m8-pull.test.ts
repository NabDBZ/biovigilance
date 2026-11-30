// M8-05 : lecture planifiée des API d'agrégats (simulacres), journal, faits sans PII, reproductibilité.
// REQ-M8-001 REQ-M8-012
import {
  AGGREGATE_ENDPOINTS,
  buildAggregateResponse,
  type AggregateEndpointDef,
  type AggregateResponse,
  type M8Fact,
} from '@biovigil/contracts/m8';
import type { AggregateCase } from '@biovigil/contracts/m1';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AggregatePullError,
  HttpAggregateSource,
  type AggregateSource,
  type FetchLike,
} from '../src/m8/pull/client.js';
import { aggregateToFacts, caseToFact } from '../src/m8/pull/facts.js';
import { PullService } from '../src/m8/pull/pull.service.js';
import { casesWindow } from '../src/m8/pull/schedule.js';
import { PrismaPullStore, type PullRecord, type PullStore } from '../src/m8/pull/store.js';
import { createMigratedDb, TEST_DATABASE_URL } from './helpers.js';

const ASOF = '2027-03-01T05:00:00.000Z';
const U = (n: number) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

const def = (module: string, endpoint: string): AggregateEndpointDef => {
  const d = AGGREGATE_ENDPOINTS.find((e) => e.module === module && e.endpoint === endpoint);
  if (!d) throw new Error('endpoint');
  return d;
};

const kase: AggregateCase = {
  caseId: U(1),
  versionNo: 1,
  receivedAt: '2027-01-05T15:00:00.000Z',
  day0: '2027-01-05',
  country: 'CA',
  sourceType: 'spontaneous',
  sourceNature: 'unsolicited',
  serious: true,
  seriousnessCriteria: [],
  expectedness: 'unexpected',
  outcome: 'recovered',
  sex: 'unknown',
  pts: [],
  specialSituations: ['overdose'],
  suspectPresentationIds: [U(3), U(2)],
  suspectProductIds: [U(4)],
  nullified: false,
} as unknown as AggregateCase;

/** Source simulée : réponses construites par le contrat commun. */
function fakeSource(items: Record<string, { dims: Record<string, never>; sum?: number }[]> = {}) {
  const calls: string[] = [];
  const source: AggregateSource = {
    async fetchAggregate(d, q) {
      calls.push(d.path);
      if (d.endpoint === 'sales' && d.module === 'm4' && !items['m4.sales']) {
        throw new AggregatePullError('not_served', 404);
      }
      if (d.endpoint === 'complaints') throw new AggregatePullError('contract_mismatch');
      return buildAggregateResponse(d, { asOf: q.asOf }, items[`${d.module}.${d.endpoint}`] ?? []);
    },
    async fetchCases() {
      calls.push('/api/v1/m1/aggregate/cases');
      return [kase];
    },
  };
  return { source, calls };
}

class MemoryPullStore implements PullStore {
  readonly pulls: PullRecord[] = [];
  readonly facts: M8Fact[] = [];
  async hasSucceeded(m: string, e: string, h: string, asOf: string) {
    return this.pulls.some(
      (p) =>
        p.sourceModule === m &&
        p.endpoint === e &&
        p.paramsHash === h &&
        p.asOf === asOf &&
        p.status === 'succeeded',
    );
  }
  async record(p: PullRecord, facts: readonly M8Fact[]) {
    this.pulls.push(p);
    this.facts.push(...facts);
    return `pull-${this.pulls.length}`;
  }
}

describe('REQ-M8-001 conversion des agrégats en faits', () => {
  it('datation : dimension déclarée, repli, jour de lecture, lignes sans date ignorées', () => {
    const capa = def('m7', 'capa');
    const res = buildAggregateResponse(capa, { asOf: ASOF }, [
      {
        dims: {
          sourceType: 'deviation',
          status: 'closed',
          dueDay: '2027-02-20',
          implementedDay: '2027-02-12',
        },
      },
      {
        dims: {
          sourceType: 'deviation',
          status: 'planned',
          dueDay: '2027-03-20',
          implementedDay: null,
        },
      },
    ]);
    const facts = aggregateToFacts(capa, res, '2027-03-01');
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ kind: 'm7.capa', at: '2027-02-12', pulledDay: '2027-03-01' });

    const runs = def('m3', 'runs');
    const r = buildAggregateResponse(runs, { asOf: ASOF }, [
      {
        dims: {
          strategyId: 's',
          frequencyDays: 7,
          strategyStatus: 'active',
          runStatus: 'scheduled',
          scheduledDay: '2027-02-02',
          completedDay: null,
        },
      },
    ]);
    expect(aggregateToFacts(runs, r, '2027-03-01')[0]!.at).toBe('2027-02-02');

    const sops = def('m7', 'sops');
    const s = buildAggregateResponse(sops, { asOf: ASOF }, [
      {
        dims: {
          family: 'PV',
          status: 'effective',
          reviewState: 'ok',
          effectiveDay: '2026-01-01',
          nextReviewDay: '2028-01-01',
        },
      },
    ]);
    expect(aggregateToFacts(sops, s, '2027-03-01')[0]).toMatchObject({ at: '2027-03-01' });

    const sales = def('m4', 'sales');
    const v = buildAggregateResponse(sales, { asOf: ASOF }, [
      { dims: { presentationId: U(2), month: '2027-01' }, sum: 10 },
    ]);
    expect(aggregateToFacts(sales, v, '2027-03-01')[0]).toMatchObject({
      at: '2027-01-01',
      sum: 10,
    });
  });

  it('un cas de M1 devient un fait sans identifiant de cas ni date de réception', () => {
    const f = caseToFact(kase, '2027-03-01');
    expect(f).toMatchObject({
      kind: 'm1.cases',
      at: '2027-01-05',
      count: 1,
      dims: {
        nullified: false,
        duplicate: false,
        seriousness: 'serious',
        presentationId: U(2),
        productId: U(4),
      },
    });
    expect(JSON.stringify(f)).not.toContain(U(1));
  });
});

describe('PullService', () => {
  const opts = { asOf: ASOF, casesFrom: '2024-03-01', casesTo: '2027-03-01' };

  it('lit chaque endpoint, journalise et tolère non servi et contrat refusé', async () => {
    const { source, calls } = fakeSource({
      'm4.sales': [{ dims: { presentationId: U(2), month: '2027-01' } as never, sum: 5 }],
    });
    const store = new MemoryPullStore();
    const out = await new PullService(source, store).runAll(opts);
    expect(calls).toHaveLength(AGGREGATE_ENDPOINTS.length + 1);
    expect(out).toHaveLength(AGGREGATE_ENDPOINTS.length + 1);
    const by = (m: string, e: string) =>
      store.pulls.find((p) => p.sourceModule === m && p.endpoint === e)!;
    expect(by('m1', 'cases')).toMatchObject({ status: 'succeeded', rowCount: 1 });
    expect(by('m4', 'complaints')).toMatchObject({
      status: 'failed',
      errorCode: 'contract_mismatch',
      rowCount: 0,
    });
    expect(by('m4', 'sales').status).toBe('succeeded');
    expect(by('m0', 'deadlines').payloadSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(store.facts.filter((f) => f.kind === 'm4.sales')).toHaveLength(1);
  });

  it('endpoint non servi : journalisé « not_served », la lecture continue', async () => {
    const { source } = fakeSource();
    const store = new MemoryPullStore();
    await new PullService(source, store).runAll(opts);
    expect(store.pulls.find((p) => p.endpoint === 'sales')).toMatchObject({
      status: 'not_served',
      errorCode: 'not_served_404',
    });
  });

  it('REQ-M8-012 : même asOf, même lecture réussie : pas de rejeu', async () => {
    const { source, calls } = fakeSource({ 'm4.sales': [] });
    const store = new MemoryPullStore();
    const svc = new PullService(source, store);
    await svc.runAll(opts);
    const first = calls.length;
    const again = await svc.runAll(opts);
    // Seules les lectures non réussies (contrat refusé) sont retentées.
    expect(again.filter((o) => o.status === 'skipped').length).toBe(AGGREGATE_ENDPOINTS.length);
    expect(calls.length - first).toBe(1);
  });

  it('fenêtre des cas : 36 mois avant asOf', () => {
    expect(casesWindow(new Date(ASOF))).toEqual({ casesFrom: '2024-03-01', casesTo: '2027-03-01' });
  });
});

describe('HttpAggregateSource : contrat strict, sans PII', () => {
  const sales = def('m4', 'sales');
  const good = buildAggregateResponse(sales, { asOf: ASOF }, [
    { dims: { presentationId: U(2), month: '2027-01' }, sum: 3 },
  ]);
  const mk = (body: unknown, status = 200): HttpAggregateSourceFetch => ({
    calls: [],
    fetch: (async (url: string, init?: { headers?: Record<string, string> }) => {
      (mk.last = mk.last ?? []).push({ url, auth: init?.headers?.['authorization'] ?? '' });
      return { ok: status < 400, status, json: async () => body };
    }) as FetchLike,
  });
  mk.last = [] as { url: string; auth: string }[];
  type HttpAggregateSourceFetch = { calls: never[]; fetch: FetchLike };
  const client = (body: unknown, status = 200) =>
    new HttpAggregateSource({
      baseUrl: 'http://api.test',
      token: 'svc-token',
      fetch: mk(body, status).fetch,
    });

  it('lit avec le jeton de service et valide la réponse', async () => {
    const res = (await client(good).fetchAggregate(sales, { asOf: ASOF })) as AggregateResponse;
    expect(res.rows).toHaveLength(1);
    const last = mk.last.at(-1)!;
    expect(last.url).toBe(
      `http://api.test/api/v1/m4/aggregate/sales?asOf=${encodeURIComponent(ASOF)}`,
    );
    expect(last.auth).toBe('Bearer svc-token');
  });

  it('refuse une dimension interdite (PII), un champ inattendu et un mauvais endpoint', async () => {
    const pii = { ...good, dimensions: [...good.dimensions, 'patientName'] };
    await expect(client(pii).fetchAggregate(sales, { asOf: ASOF })).rejects.toMatchObject({
      code: 'contract_mismatch',
    });
    await expect(
      client({ ...good, extra: 1 }).fetchAggregate(sales, { asOf: ASOF }),
    ).rejects.toMatchObject({ code: 'contract_mismatch' });
    await expect(
      client({ ...good, endpoint: 'other' }).fetchAggregate(sales, { asOf: ASOF }),
    ).rejects.toMatchObject({ code: 'contract_mismatch' });
  });

  it('404 = non servi ; 500 = erreur HTTP ; réseau = network', async () => {
    await expect(client({}, 404).fetchAggregate(sales, { asOf: ASOF })).rejects.toMatchObject({
      code: 'not_served',
      status: 404,
    });
    await expect(client({}, 500).fetchAggregate(sales, { asOf: ASOF })).rejects.toMatchObject({
      code: 'http_error',
      status: 500,
    });
    const broken = new HttpAggregateSource({
      baseUrl: 'http://x',
      token: 't',
      fetch: (async () => {
        throw new Error('boom');
      }) as FetchLike,
    });
    await expect(broken.fetchAggregate(sales, { asOf: ASOF })).rejects.toMatchObject({
      code: 'network',
    });
  });

  it('cas de M1 : pagination par curseur, schéma strict', async () => {
    const pages = [
      {
        asOf: ASOF,
        receivedFrom: '2024-03-01',
        receivedTo: '2027-03-01',
        items: [kase],
        nextCursor: 'c2',
        total: 2,
      },
      {
        asOf: ASOF,
        receivedFrom: '2024-03-01',
        receivedTo: '2027-03-01',
        items: [{ ...kase, caseId: U(9) }],
        total: 2,
      },
    ];
    let i = 0;
    const c = new HttpAggregateSource({
      baseUrl: 'http://api.test',
      token: 't',
      fetch: (async () => ({ ok: true, status: 200, json: async () => pages[i++] })) as FetchLike,
    });
    expect(await c.fetchCases({ asOf: ASOF, from: '2024-03-01', to: '2027-03-01' })).toHaveLength(
      2,
    );
    const strict = new HttpAggregateSource({
      baseUrl: 'http://api.test',
      token: 't',
      fetch: (async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ...pages[1], items: [{ ...kase, patientName: 'x' }] }),
      })) as FetchLike,
    });
    await expect(
      strict.fetchCases({ asOf: ASOF, from: '2024-03-01', to: '2027-03-01' }),
    ).rejects.toMatchObject({ code: 'contract_mismatch' });
  });
});

describe.skipIf(!TEST_DATABASE_URL)('PrismaPullStore (PostgreSQL)', () => {
  let db: { url: string; drop: () => Promise<void> };
  let prisma: PrismaClient;
  beforeAll(async () => {
    db = await createMigratedDb('m8pull');
    prisma = new PrismaClient({ datasourceUrl: db.url });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.drop();
  });

  it('journal en ajout seulement, faits liés à la lecture, rejeu évité', async () => {
    const { source } = fakeSource({
      'm4.sales': [{ dims: { presentationId: U(2), month: '2027-01' } as never, sum: 5 }],
    });
    const store = new PrismaPullStore(prisma);
    const svc = new PullService(source, store);
    const opts = { asOf: ASOF, casesFrom: '2024-03-01', casesTo: '2027-03-01' };
    await svc.runAll(opts);
    const pulls = await prisma.m8AggregatePull.findMany();
    expect(pulls).toHaveLength(AGGREGATE_ENDPOINTS.length + 1);
    const sales = pulls.find((p) => p.endpoint === 'sales')!;
    const facts = await prisma.m8FactDaily.findMany({ where: { pullId: sales.id } });
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ factKind: 'm4.sales', productPresentationId: U(2) });
    expect(Number(facts[0]!.valueDen)).toBe(5);
    expect(facts[0]!.pulledDay?.toISOString().slice(0, 10)).toBe('2027-03-01');
    const cases = await prisma.m8FactDaily.findMany({ where: { factKind: 'm1.cases' } });
    expect(cases).toHaveLength(1);
    expect(JSON.stringify(cases[0]!.dimensionKey)).not.toContain(U(1));
    // Rejeu avec les mêmes paramètres : seules les lectures en échec sont retentées.
    await svc.runAll(opts);
    const after = await prisma.m8AggregatePull.count();
    expect(after).toBe(pulls.length + 1);
  });
});
