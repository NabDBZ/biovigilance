/** Contrats M8 : manifeste, registre, catalogue des indicateurs, API d'agrégats, routes. */
import { describe, expect, it } from 'vitest';
import {
  EVENT_REGISTRY,
  FORBIDDEN_EVENT_PAYLOAD_FIELDS,
  RULE_CODE_REGISTRY,
  deadlineRuleDefSchema,
  inspectEventPayloadSchema,
  permissionDefSchema,
  type BiovigilModuleManifest,
} from '../../src/index.js';
import { generateOpenApiDocument } from '../../src/openapi.js';
import * as m8 from '../../src/m8/index.js';

interface RegistryLint {
  lintManifest(manifest: BiovigilModuleManifest): string[];
  lintEventDefs(defs: readonly unknown[]): string[];
}
const LINT_PATH = new URL('../../../../tools/contracts/src/lint.ts', import.meta.url).href;
const loadLint = async () => (await import(/* @vite-ignore */ LINT_PATH)) as RegistryLint;

/** Codes du §9 de la spec M8 (32). */
const SPEC_CODES = [
  ...['001', '002', '003', '004', '005', '006', '007'],
  ...['010', '011', '012'],
  ...['020', '021', '022', '023'],
  ...['030', '031', '032', '033', '034'],
  ...['040', '041', '042', '043', '044', '045', '046'],
  ...['050', '051', '052', '053', '054', '055'],
].map((n) => `KPI-M8-${n}`);

describe('M8 — manifeste et registre', () => {
  it('le lint des registres est vert sur le manifeste M8', async () => {
    const lint = await loadLint();
    expect(lint.lintManifest(m8.M8_MANIFEST)).toEqual([]);
    expect(lint.lintEventDefs(m8.M8_EVENTS)).toEqual([]);
  });

  it('publie les 7 événements `stats.*` du registre, sans PII', () => {
    const published = EVENT_REGISTRY.filter((e) => e.emitter === 'm8').map((e) => e.name);
    expect(m8.M8_EVENTS.map((e) => e.name).sort()).toEqual(published.sort());
    expect(published).toHaveLength(7);
    for (const def of m8.M8_EVENTS) expect(inspectEventPayloadSchema(def.payload)).toEqual([]);
  });

  it('s’abonne à tous les événements qui désignent M8 (58)', () => {
    const expected = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.includes('m8') || e.announcedConsumers.includes('m8'),
    )
      .map((e) => e.name)
      .sort();
    expect(m8.M8_SUBSCRIPTIONS.map((s) => s.event).sort()).toEqual(expected);
    expect(expected).toHaveLength(58);
  });

  it('déclare M8_EXEC_MONTHLY_REPORT conforme au registre (7 jours civils)', () => {
    const reg = RULE_CODE_REGISTRY.find((r) => r.code === 'M8_EXEC_MONTHLY_REPORT');
    expect(reg?.module).toBe('m8');
    expect(reg?.shape).toBe('calendar_days');
    const [rule] = m8.M8_DEADLINE_RULES;
    expect(deadlineRuleDefSchema.safeParse(rule).success).toBe(true);
    expect(rule?.computation).toEqual({ kind: 'calendar_days', days: 7 });
  });

  it('permissions valides ; executive_reader sans détail, export ni signature', () => {
    for (const p of m8.M8_PERMISSIONS) {
      expect(permissionDefSchema.safeParse(p).success, p.code).toBe(true);
    }
    const byCode = new Map(m8.M8_PERMISSIONS.map((p) => [p.code, p.defaultRoles]));
    for (const code of [
      'm8.drilldown.read',
      'm8.export.internal',
      'm8.export.external',
      'm8.snapshot.sign',
      'm8.exec_report.sign',
    ] as const) {
      expect(byCode.get(code)).not.toContain('executive_reader');
    }
    expect(byCode.get('m8.dashboard.read')).toContain('executive_reader');
    expect(byCode.get('m8.job.run')).toEqual([]);
  });

  it('flags prudents : seuil 5, masquage pour la direction, deux rapports', () => {
    const flags = new Map(m8.M8_FEATURE_FLAGS.map((f) => [f.key, f.prudentDefault]));
    expect(flags.get('m8.small_cell.threshold')).toBe(5);
    expect(flags.get('m8.small_cell.apply_to_executive')).toBe(true);
    expect(flags.get('m8.post_market_studies.enabled')).toBe(false);
    expect(flags.get('m8.exec_report.consolidate_m5')).toBe(false);
  });
});

describe('M8 — catalogue des indicateurs (REQ-M8-003, REQ-M8-004)', () => {
  it('couvre exactement les 32 codes du §9, une version 1 chacun', () => {
    expect([...m8.M8_METRIC_CODES].sort()).toEqual([...SPEC_CODES].sort());
    for (const d of m8.M8_METRIC_CATALOGUE) expect(d.version).toBe(1);
  });

  it('chaque définition est écrite en FR et EN et a une valeur attendue par mois', () => {
    for (const d of m8.M8_METRIC_CATALOGUE) {
      for (const field of [d.title, d.formula, d.source, d.exclusions]) {
        expect(field.fr.length, d.code).toBeGreaterThan(3);
        expect(field.en.length, d.code).toBeGreaterThan(3);
      }
      expect(m8.m8ExprSchema.safeParse(d.expr).success, d.code).toBe(true);
      expect(d.fixture.ref).toBe(m8.M8_FIXTURE_REF);
      const series = Object.values(d.fixture.expected);
      expect(series.length, d.code).toBeGreaterThan(0);
      for (const s of series) expect(s, d.code).toHaveLength(2);
    }
  });

  it('les sources citées sont des faits connus (agrégats, événements, états)', () => {
    const known = new Set([
      ...m8.AGGREGATE_ENDPOINTS.map((e) => e.factKind),
      m8.M8_M1_CASES_ENDPOINT.factKind,
      'state.signal',
      'ev.safety.risk_communication.disseminated',
      'ev.icsr.ack',
    ]);
    for (const d of m8.M8_METRIC_CATALOGUE) {
      for (const k of m8.factKindsOf(d.expr)) expect(known.has(k), `${d.code} ${k}`).toBe(true);
      expect(d.sourceRefs.sort()).toEqual(m8.factKindsOf(d.expr));
    }
  });
});

describe('M8 — API d’agrégats (DC-M8-02, REQ-M8-001)', () => {
  it('chaque endpoint a une permission du module source et aucune dimension PII', () => {
    const norm = (s: string) => s.toLowerCase().replace(/[_-]/g, '');
    const forbidden = new Set(FORBIDDEN_EVENT_PAYLOAD_FIELDS.map(norm));
    expect(m8.AGGREGATE_ENDPOINTS).toHaveLength(27);
    for (const e of m8.AGGREGATE_ENDPOINTS) {
      expect(e.permission).toBe(`${e.module === 'm0' ? 'core' : e.module}.aggregate.read`);
      expect(e.path).toBe(`/api/v1/${e.module}/aggregate/${e.endpoint}`);
      for (const d of e.dimensions) expect(forbidden.has(norm(d)), d).toBe(false);
      expect(m8.AGGREGATE_FACT_TIME[e.factKind], e.factKind).toBeDefined();
    }
  });

  it('regroupe de façon déterministe et contrôle les dimensions', () => {
    const def = m8.findAggregateEndpoint('m4', 'recalls')!;
    const q = { asOf: '2027-03-01T05:00:00.000Z' };
    const items = [
      { dims: { recallClass: 'II', status: 'closed', decisionDay: '2027-01-02', closedDay: null } },
      { dims: { recallClass: 'I', status: 'decided', decisionDay: '2027-02-02', closedDay: null } },
      { dims: { recallClass: 'II', status: 'closed', decisionDay: '2027-01-02', closedDay: null } },
    ];
    const a = m8.buildAggregateResponse(def, q, items);
    const b = m8.buildAggregateResponse(def, q, [...items].reverse());
    expect(a).toEqual(b);
    expect(a.total).toBe(3);
    expect(a.rows.map((r) => r.count)).toEqual([1, 2]);
    expect(m8.aggregateResponseSchema.safeParse(a).success).toBe(true);
    expect(m8.aggregateIssues(a, def)).toEqual([]);
    expect(m8.aggregateIssues({ ...a, dimensions: [...a.dimensions, 'email'] }, def)).toEqual([
      'dimension interdite (PII) : email',
      'dimension non déclarée : email',
    ]);
  });

  it('masque les dates postérieures à asOf', () => {
    const asOf = new Date('2027-03-01T05:00:00Z');
    expect(m8.dayAsOf(new Date('2027-02-28T12:00:00Z'), asOf)).toBe('2027-02-28');
    expect(m8.dayAsOf(new Date('2027-03-02T12:00:00Z'), asOf)).toBeNull();
  });
});

describe('M8 — routes', () => {
  it('chaque route déclare une permission M8 et génère un OpenAPI', () => {
    const codes = new Set<string>(m8.M8_PERMISSIONS.map((p) => p.code));
    for (const r of m8.M8_ROUTES) expect(codes.has(r.access), r.operationId).toBe(true);
    const doc = generateOpenApiDocument(m8.M8_ROUTES, {
      title: 'BioVigil — API M8',
      version: '0.1.0',
    });
    expect(Object.keys(doc.paths ?? {})).toContain('/api/v1/m8/metrics/{code}/series');
  });
});
