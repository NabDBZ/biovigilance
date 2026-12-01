// Tests d'acceptation M8 (spec §13) — statistiques et tableaux de bord consolidés (lot M8-15).
// Titres identiques à `m8.feature`. Données 100 % synthétiques (jeu fixe `fixture-kpi@1`).
import { FORBIDDEN_EVENT_PAYLOAD_FIELDS } from '@biovigil/contracts';
import {
  AGGREGATE_ENDPOINTS,
  aggregateIssues,
  buildAggregateResponse,
  M8_METRIC_CATALOGUE,
  M8_SERVICE_PERMISSIONS,
} from '@biovigil/contracts/m8';
import { describe, expect, it } from 'vitest';
import {
  InMemoryProjectionStore,
  ProjectionService,
  type ProjectedEvent,
} from '../../../src/m8-stats/projections/projector.js';
import {
  approveCatalogue,
  createM8TestBed,
  proofFor,
  serviceContext,
  type M8TestBed,
} from '../../../src/m8-stats/test-support/setup.js';

const F = {
  from: '2027-01-01',
  to: '2027-02-28',
  asOf: '2027-03-01T05:00:00.000Z',
  granularity: 'month',
};
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const norm = (s: string) => s.toLowerCase().replace(/[_-]/g, '');
const FORBIDDEN = new Set(FORBIDDEN_EVENT_PAYLOAD_FIELDS.map(norm));

/** Toutes les clés d'un objet JSON, récursivement. */
function keysOf(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => keysOf(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysOf(x, out);
    }
  }
  return out;
}

async function signedSnapshot(t: M8TestBed) {
  await approveCatalogue(t);
  const ra = t.as('regulatory_affairs');
  const qa = t.as('qa');
  const s = await t.snapshots.create(ra, {
    title: 'Comité synthétique',
    kind: 'adhoc',
    metrics: ['KPI-M8-001', 'KPI-M8-050'],
    filters: F,
    audience: 'internal',
  });
  await t.snapshots.freeze(ra, { id: s.id });
  await t.snapshots.submit(ra, { id: s.id });
  const ch = await t.snapshots.signChallenge(qa, { id: s.id });
  await t.snapshots.sign(qa, { id: s.id }, { esign: proofFor(t, qa, ch.challengeId) });
  return { ra, qa, id: s.id };
}

async function monthlyReport(t: M8TestBed) {
  await approveCatalogue(t);
  t.clock.set(new Date('2027-02-01T15:00:00Z'));
  await t.execReports.generate(serviceContext(t), { month: '2027-01' });
  for (const [who, meaning] of [
    [t.as('regulatory_affairs'), 'authored'],
    [t.as('pv_head'), 'reviewed'],
    [t.as('qa'), 'approved'],
  ] as const) {
    const c = await t.execReports.signChallenge(who, { month: '2027-01' }, { meaning });
    await t.execReports.sign(
      who,
      { month: '2027-01' },
      { meaning, esign: proofFor(t, who, c.challengeId) },
    );
  }
}

describe('Fonctionnalité: Statistiques et tableaux de bord consolidés', () => {
  it('@REQ-M8-001 Scénario: Aucune donnée personnelle dans M8', async () => {
    const t = createM8TestBed();
    const { qa, id } = await signedSnapshot(t);
    const responses = [
      await t.query.metrics(qa),
      await t.query.dashboard(qa, 'products', F),
      await t.query.dashboard(qa, 'protocols', F),
      await t.query.dashboard(qa, 'compliance', F),
      await t.query.series(qa, 'KPI-M8-004', F),
      await t.snapshots.get(qa, { id }),
    ];
    for (const r of responses) {
      for (const k of keysOf(r)) expect(FORBIDDEN.has(norm(k)), k).toBe(false);
      expect(JSON.stringify(r)).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    }
    // Une dimension d'agrégat interdite (PII) est refusée par le contrat commun.
    const def = AGGREGATE_ENDPOINTS.find((e) => e.endpoint === 'complaints')!;
    const res = buildAggregateResponse(def, { asOf: F.asOf }, []);
    expect(
      aggregateIssues({ ...res, dimensions: [...res.dimensions, 'reporterName'] }, def),
    ).toContain('dimension interdite (PII) : reporterName');
  });

  it('@REQ-M8-001 Scénario: M8 est en lecture seule sur les autres modules', () => {
    for (const p of M8_SERVICE_PERMISSIONS) {
      const readOnly = /\.(aggregate\.read|gvp_dashboard\.read|deadline\.read)$/.test(p);
      const own = p.startsWith('m8.') || p.startsWith('core.document.');
      expect(readOnly || own, p).toBe(true);
      expect(/\.(write|delete|update|submit|approve|sign|manage)$/.test(p), p).toBe(false);
    }
  });

  it('@REQ-M8-002 Scénario: Une cellule sous le seuil est masquée dans un export externe', async () => {
    const t = createM8TestBed();
    const ra = t.as('regulatory_affairs');
    const r = await t.exports.create(ra, {
      metrics: ['KPI-M8-002'],
      filters: F,
      format: 'csv',
      audience: 'external',
      locale: 'fr',
    });
    const csv = text((await t.exports.download(ra, { id: r.exportId })).bytes);
    const rows = csv
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n')
      .map((l) => l.split(','));
    const cell = (series: string, bucket: string) =>
      rows.find((c) => c[3] === series && c[4] === bucket)![7];
    expect(cell('serious', '2027-01')).toBe('< 5');
    expect(cell('non_serious', '2027-01')).toBe('< 5');
    expect(r.smallCellApplied).toBe(true);
  });

  it('@REQ-M8-002 Scénario: Le seuil et le périmètre sont paramétrables', async () => {
    const t = createM8TestBed();
    // Seuil de 3 : valeurs 1 et 2 masquées ; 3 et plus visibles (jeu fixe : 1 cas non grave en janvier).
    const settings = t.platform.settings as unknown as { value(k: string): Promise<unknown> };
    settings.value = async (k: string) => (k === 'm8.small_cell.threshold' ? 3 : 5);
    const ra = t.as('regulatory_affairs');
    const r = await t.exports.create(ra, {
      metrics: ['KPI-M8-001'],
      filters: F,
      format: 'csv',
      audience: 'external',
      locale: 'fr',
    });
    const rows = text((await t.exports.download(ra, { id: r.exportId })).bytes)
      .trim()
      .split('\r\n')
      .map((l) => l.split(','));
    expect(rows.find((c) => c[4] === '2027-02')![7]).toBe('< 3');
    expect(rows.find((c) => c[4] === '2027-01')![7]).toBe('4');
  });

  it('@REQ-M8-003 @REQ-M8-004 Scénario: Chaque indicateur a une définition approuvée et un test sur le jeu fixe', async () => {
    const t = createM8TestBed();
    await approveCatalogue(t);
    const qa = t.as('qa');
    const s = await t.query.series(qa, 'KPI-M8-050', F);
    const get = (k: string) => s.series.find((x) => x.key === k)!.points.map((p) => p.value);
    const def = M8_METRIC_CATALOGUE.find((d) => d.code === 'KPI-M8-050')!;
    expect(get('regulatory:M1_HC_SERIOUS_DOMESTIC_ADR_15D')).toEqual(
      def.fixture.expected['regulatory:M1_HC_SERIOUS_DOMESTIC_ADR_15D'],
    );
    expect(s.definition.status).toBe('approved');
    const view = (await t.query.metrics(qa)).items.find((m) => m.code === 'KPI-M8-050')!;
    for (const field of [view.formula, view.source, view.exclusions])
      expect(field.fr.length).toBeGreaterThan(5);
    expect(view.periodKind).toBe('month');
    expect(view.expected).toEqual(def.fixture.expected);
  });

  it('@REQ-M8-003 Scénario: Une définition non approuvée ne peut pas être figée', async () => {
    const t = createM8TestBed();
    const ra = t.as('regulatory_affairs');
    const s = await t.snapshots.create(ra, {
      title: 'x y z',
      kind: 'adhoc',
      metrics: ['KPI-M8-001'],
      filters: F,
      audience: 'internal',
    });
    await expect(t.snapshots.freeze(ra, { id: s.id })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('@REQ-M8-005 Scénario: Un instantané signé est immuable', async () => {
    const t = createM8TestBed();
    const { qa, id } = await signedSnapshot(t);
    await expect(t.snapshots.modify(qa, { id }, { frozenPayload: [] })).rejects.toMatchObject({
      code: 'LOCKED',
    });
    const hist = await t.core.audit.history(qa, {
      module: 'm8',
      type: 'snapshot',
      id: id as never,
    });
    expect(hist.some((h) => (h.metadata as { denied?: boolean } | undefined)?.denied)).toBe(true);
    expect((await t.snapshots.get(qa, { id })).status).toBe('signed');
  });

  it('@REQ-M8-006 Scénario: Le passage au détail respecte les droits du module source', async () => {
    const t = createM8TestBed();
    await expect(
      t.query.drilldown(t.as('executive_reader'), 'KPI-M8-001', { from: F.from, to: F.to }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const link = await t.query.drilldown(t.as('qa'), 'KPI-M8-001', { from: F.from, to: F.to });
    expect(Object.keys(link).sort()).toEqual(['href', 'module']);
  });

  it("@REQ-M8-007 Scénario: Le respect des délais n'utilise que les statuts met et missed", async () => {
    const t = createM8TestBed();
    const rule = 'M1_HC_SERIOUS_DOMESTIC_ADR_15D';
    for (const status of ['open', 'waived', 'superseded']) {
      t.store.factList.push({
        kind: 'm0.deadlines',
        at: '2027-01-14',
        dims: { ruleCode: rule, status, late: false, internal: false, transmission: true },
        count: 1,
        pulledDay: '2027-02-28',
      });
    }
    const s = await t.query.series(t.as('qa'), 'KPI-M8-050', F);
    const get = (k: string) => s.series.find((x) => x.key === k)!.points.map((p) => p.value);
    expect(get(`regulatory:${rule}`)).toEqual([0.5, 1]);
    expect(get('internal')).toEqual([0.5, null]);
  });

  it("@REQ-M8-008 Scénario: L'exécution de la veille est comparée à la fréquence de la stratégie", async () => {
    const t = createM8TestBed();
    const s = await t.query.series(t.as('qa'), 'KPI-M8-043', F);
    const get = (k: string) => s.series.find((x) => x.key === k)!.points.map((p) => p.value);
    expect(get('executed')[1]).toBe(5);
    expect(get('expected')[1]).toBe(6);
    expect(get('ratio')[1]).toBeCloseTo(0.833333, 5);
  });

  it('@REQ-M8-009 Scénario: Rapport mensuel généré et approuvé', async () => {
    const t = createM8TestBed();
    await monthlyReport(t);
    const exec = t.as('executive_reader');
    const seen = await t.execReports.get(exec, { month: '2027-01' });
    expect(seen.status).toBe('signed');
    const r = (await t.store.execReports.list())[0]!;
    const dl = (
      await t.platform.deadlines.listForEntity({
        module: 'm8',
        type: 'exec_report',
        id: r.id as never,
      })
    )[0]!;
    expect(dl.rule).toBe('M8_EXEC_MONTHLY_REPORT');
    expect(dl.status).toBe('met');
  });

  it('@REQ-M8-010 Scénario: Les exports, instantanés, signatures et diffusions sont audités', async () => {
    const t = createM8TestBed();
    const { qa } = await signedSnapshot(t);
    const e = await t.exports.create(qa, {
      metrics: ['KPI-M8-001'],
      filters: F,
      format: 'csv',
      audience: 'internal',
      locale: 'fr',
    });
    await t.exports.download(qa, { id: e.exportId });
    const actions = async (type: string, id: string) =>
      (await t.core.audit.history(qa, { module: 'm8', type, id: id as never })).map(
        (h) => h.action,
      );
    expect(await actions('export', e.exportId)).toEqual(['export', 'export']);
    const snap = (await t.store.snapshots.list())[0]!;
    expect(await actions('snapshot', snap.id)).toEqual([
      'create',
      'status_change',
      'submit',
      'sign',
    ]);
    await monthlyReport(createM8TestBed());
    const t2 = createM8TestBed();
    await monthlyReport(t2);
    await t2.execReports.distribute(t2.as('regulatory_affairs'), { month: '2027-01' });
    const report = (await t2.store.execReports.list())[0]!;
    const hist = (
      await t2.core.audit.history(t2.as('qa'), {
        module: 'm8',
        type: 'exec_report',
        id: report.id as never,
      })
    ).map((h) => h.action);
    expect(hist).toEqual(['create', 'sign', 'sign', 'sign', 'status_change']);
  });

  it('@REQ-M8-011 Scénario: Un taux sans exposition validée est « non disponible »', async () => {
    const t = createM8TestBed();
    t.store.factList = t.store.factList.filter((f) => f.kind !== 'm2.exposure');
    const s = await t.query.series(t.as('qa'), 'KPI-M8-007', F);
    expect(s.series[0]!.points.map((p) => p.value)).toEqual([null, null]);
  });

  it('@REQ-M8-012 Scénario: Le même asOf donne la même valeur', async () => {
    const t = createM8TestBed();
    const qa = t.as('qa');
    const before = await t.query.series(qa, 'KPI-M8-001', F);
    t.store.factList.push({
      kind: 'm1.cases',
      at: '2027-01-30',
      dims: { nullified: false, duplicate: false, seriousness: 'serious' },
      count: 1,
      pulledDay: '2027-03-02',
    });
    expect(await t.query.series(qa, 'KPI-M8-001', F)).toEqual(before);
  });

  it('@REQ-M8-012 Scénario: Le rejeu des événements redonne le même état', async () => {
    const id = (n: number) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
    const sig = id(900);
    const events: ProjectedEvent[] = [
      {
        id: id(1),
        name: 'safety.signal.detected',
        occurredAt: '2027-01-05T15:00:00Z',
        payload: { signalId: sig, substanceId: id(2), sourceType: 'literature', sourceRefs: [] },
      },
      {
        id: id(3),
        name: 'safety.signal.validated',
        occurredAt: '2027-01-06T15:00:00Z',
        payload: { signalId: sig, priority: 'high', rationale: 'x' },
      },
      {
        id: id(4),
        name: 'safety.signal.closed',
        occurredAt: '2027-02-10T15:00:00Z',
        payload: { signalId: sig, conclusion: 'refuted', reason: 'x' },
      },
    ];
    const run = async (evs: ProjectedEvent[]) => {
      const store = new InMemoryProjectionStore();
      const svc = new ProjectionService(store);
      for (const e of evs) await svc.apply(e);
      return store.snapshot();
    };
    expect(await run([...events].reverse().concat(events))).toEqual(await run(events));
  });
});
