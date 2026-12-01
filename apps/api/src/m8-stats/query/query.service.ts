/**
 * API de requêtes de M8 (lot M8-07, §7) : définitions, séries d'un indicateur (filtres,
 * comparaison de périodes, petits nombres), tableaux de bord E1 à E3 et passage au détail.
 *
 * Lecture seule : les faits viennent des projections et des lectures d'agrégats (jamais de la
 * base d'un autre module). Les valeurs sont celles du moteur pur `compute()` ; le masquage des
 * petits nombres s'applique selon l'audience et le rôle du lecteur (REQ-M8-002). Le passage au
 * détail ne renvoie qu'un lien vers l'écran du module source, qui applique son propre contrôle
 * d'accès (REQ-M8-006) : `executive_reader` n'a pas la permission `m8.drilldown.read`.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import {
  M8_METRIC_CATALOGUE,
  m8FiltersSchema,
  m8DrilldownQuerySchema,
  type M8Dashboard,
  type M8DefinitionStatus,
  type M8DashboardView,
  type M8Fact,
  type M8Filters,
  type M8MetricDefinitionDef,
  type M8MetricSeries,
  type M8Point,
} from '@biovigil/contracts/m8';
import { compute, type ComputedSeries } from '../metrics/compute.js';
import { definitionHash, definitionView, resolveDefinition } from '../metrics/definitions.js';
import {
  additiveFamilyOf,
  discloseSeries,
  normalizeThreshold,
  smallCellApplies,
  type DisclosureContext,
  type SmallCellSettings,
} from '../disclosure/small-cells.js';
import { dayOfInstant } from '../metrics/intervals.js';
import { fail, isExecutiveOnly, parseInput, read, type M8Platform } from '../common/platform.js';
import type { M8Store } from '../store/store.js';

/** Filtres de dimensions applicables selon les dimensions déclarées de l'indicateur. */
const DIMENSION_FILTERS = [
  'productId',
  'presentationId',
  'substanceId',
  'rsdSchedule',
  'partnerId',
  'protocolKind',
  'protocolRef',
  'ruleCode',
] as const;

/** Section « études post-commercialisation » (QO-M8-02, section non disponible). */
export const POST_MARKET_SECTION = 'e2c_studies';

/** Service de requêtes. */
export class QueryService {
  constructor(
    private readonly p: M8Platform,
    private readonly store: M8Store,
  ) {}

  /** Réglages des petits nombres (`Setting` M0 ; valeurs prudentes par défaut). */
  async smallCellSettings(): Promise<SmallCellSettings> {
    const [threshold, executive, internal] = await Promise.all([
      this.p.settings.value('m8.small_cell.threshold'),
      this.p.settings.flag('m8.small_cell.apply_to_executive'),
      this.p.settings.flag('m8.small_cell.apply_to_internal'),
    ]);
    return {
      threshold: normalizeThreshold(threshold),
      applyToExecutive: executive,
      applyToInternal: internal,
    };
  }

  /** Définitions publiées (version approuvée en base ; sinon version 1 « proposée »). */
  async metrics(ctx: RequestContext) {
    await read(this.p, ctx, 'm8.definition.read');
    const rows = await this.store.definitions.list();
    return {
      items: M8_METRIC_CATALOGUE.map((base) => {
        const r = resolveDefinition(base, rows);
        return definitionView(r.def, r.status, r.approvedAt);
      }),
    };
  }

  /** Définition du catalogue (expression) ou 404. */
  baseDefinition(code: string): M8MetricDefinitionDef {
    const def = M8_METRIC_CATALOGUE.find((d) => d.code === code);
    if (!def) fail('NOT_FOUND', 'metric_not_found', { code });
    return def;
  }

  /** Définition publiée (version et textes effectifs) et son statut. */
  async definition(code: string) {
    const base = this.baseDefinition(code);
    return resolveDefinition(base, await this.store.definitions.list());
  }

  /** Filtres validés (`from ≤ to`, comparaison appariée). */
  parseFilters(raw: unknown): M8Filters {
    return parseInput(m8FiltersSchema, raw ?? {});
  }

  /** Contexte de divulgation du lecteur. */
  disclosureOf(ctx: RequestContext, extra: Partial<DisclosureContext> = {}): DisclosureContext {
    return { ...(isExecutiveOnly(ctx) ? { executive: true } : {}), ...extra };
  }

  /** Faits filtrés par les dimensions applicables ; renvoie aussi les filtres ignorés. */
  private filterFacts(def: M8MetricDefinitionDef, facts: M8Fact[], f: M8Filters) {
    const ignored: string[] = [];
    let out = facts;
    for (const key of DIMENSION_FILTERS) {
      const value = f[key];
      if (value === undefined) continue;
      if (!def.dimensions.includes(key)) {
        ignored.push(key);
        continue;
      }
      out = out.filter((x) => x.dims[key] === value);
    }
    return { facts: out, ignored };
  }

  /**
   * Série d'un indicateur sur `facts` (moteur pur) avec divulgation. Fonction réutilisée par les
   * tableaux de bord, les exports et les instantanés (mêmes valeurs partout).
   */
  async computeMetric(
    def: M8MetricDefinitionDef,
    status: M8DefinitionStatus,
    facts: M8Fact[],
    f: M8Filters,
    asOf: string,
    disclosure: DisclosureContext,
    settings?: SmallCellSettings,
  ): Promise<M8MetricSeries> {
    const s = settings ?? (await this.smallCellSettings());
    const apply = smallCellApplies(disclosure, s);
    const { facts: scoped, ignored } = this.filterFacts(def, facts, f);
    const run = (from: string, to: string) => {
      const res = compute({
        expr: def.expr,
        facts: scoped,
        from,
        to,
        granularity: f.granularity,
        asOf,
      });
      const disclosed = discloseSeries(res.series as ComputedSeries[], def.unit, s, apply, {
        familyOf: additiveFamilyOf(def.expr),
      });
      return {
        series: disclosed.map((x) => ({
          key: x.key,
          points: x.cells.map((c, i): M8Point => {
            const b = res.buckets[i];
            return {
              bucket: b?.bucket ?? '',
              from: b?.from ?? f.from,
              to: b?.to ?? f.to,
              value: c.value,
              ...(c.numerator !== undefined ? { numerator: c.numerator } : {}),
              ...(c.denominator !== undefined ? { denominator: c.denominator } : {}),
              suppressed: c.suppressed,
              ...(c.display ? { display: c.display } : {}),
            };
          }),
        })),
      };
    };
    const main = run(f.from, f.to);
    const comparison =
      f.compareFrom && f.compareTo ? run(f.compareFrom, f.compareTo).series : undefined;
    return {
      definition: {
        code: def.code,
        version: def.version,
        status,
        hashSha256: definitionHash(def),
        unit: def.unit,
      },
      series: main.series,
      ...(comparison ? { comparison } : {}),
      // Une entrée par série : au moins une cellule masquée.
      suppressed: main.series.map((x) => x.points.some((pt) => pt.suppressed)),
      asOf,
      ignoredFilters: ignored,
      smallCell: { threshold: normalizeThreshold(s.threshold), applied: apply },
    };
  }

  /** Instant de gel : `asOf` demandé, borné à maintenant (jamais dans le futur). */
  resolveAsOf(f: M8Filters): string {
    const now = this.p.clock.now();
    if (!f.asOf) return now.toISOString();
    return new Date(f.asOf) > now ? now.toISOString() : new Date(f.asOf).toISOString();
  }

  /** `GET /metrics/:code/series`. */
  async series(ctx: RequestContext, code: string, rawFilters: unknown) {
    await read(this.p, ctx, 'm8.dashboard.read');
    const { def, status } = await this.definition(code);
    const f = this.parseFilters(rawFilters);
    const asOf = this.resolveAsOf(f);
    const facts = await this.store.facts(new Date(asOf));
    return this.computeMetric(def, status, facts, f, asOf, this.disclosureOf(ctx));
  }

  /** `GET /dashboards/{products,protocols,compliance}`. */
  async dashboard(
    ctx: RequestContext,
    dashboard: M8Dashboard,
    rawFilters: unknown,
  ): Promise<M8DashboardView> {
    await read(this.p, ctx, 'm8.dashboard.read');
    const f = this.parseFilters(rawFilters);
    const asOf = this.resolveAsOf(f);
    const facts = await this.store.facts(new Date(asOf));
    const settings = await this.smallCellSettings();
    const disclosure = this.disclosureOf(ctx);
    const rows = await this.store.definitions.list();
    const defs = M8_METRIC_CATALOGUE.filter((d) => d.dashboard === dashboard);
    const sections = new Map<string, M8MetricSeries[]>();
    for (const base of defs) {
      const { def, status } = resolveDefinition(base, rows);
      const m = await this.computeMetric(def, status, facts, f, asOf, disclosure, settings);
      sections.set(def.section, [...(sections.get(def.section) ?? []), m]);
    }
    const out: M8DashboardView['sections'] = [...sections.entries()].map(([section, metrics]) => ({
      section,
      metrics,
    }));
    if (dashboard === 'protocols') {
      // QO-M8-02 : aucun module n'enregistre les études ; section affichée « non disponible ».
      const enabled = await this.p.settings.flag('m8.post_market_studies.enabled');
      if (!enabled) {
        out.push({
          section: POST_MARKET_SECTION,
          metrics: [],
          unavailableReasonKey: 'm8.unavailable.post_market_studies',
        });
      }
    }
    const references: M8DashboardView['references'] = [];
    if (dashboard === 'products') {
      // QO-M8-03 : deux rapports ; M8 renvoie à celui de M5 sans le dupliquer.
      const consolidate = await this.p.settings.flag('m8.exec_report.consolidate_m5');
      if (!consolidate) {
        references.push({
          module: 'm5',
          href: '/homologation/reports',
          labelKey: 'm8.references.m5_monthly_report',
        });
      }
    }
    return { dashboard, asOf, sections: out, references };
  }

  /** `GET /drilldown/:code` : lien vers l'écran du module source, jamais de données. */
  async drilldown(ctx: RequestContext, code: string, rawQuery: unknown) {
    await read(this.p, ctx, 'm8.drilldown.read');
    const def = this.baseDefinition(code);
    if (!def.drilldown) fail('NOT_FOUND', 'no_drilldown', { code });
    const q = parseInput(m8DrilldownQuerySchema, rawQuery);
    const params = new URLSearchParams({ from: q.from, to: q.to });
    for (const k of ['presentationId', 'substanceId', 'ruleCode'] as const) {
      const v = q[k];
      if (v) params.set(k, v);
    }
    return { module: def.drilldown.module, href: `${def.drilldown.path}?${params.toString()}` };
  }

  /** Jour civil HE de maintenant. */
  today(): string {
    return dayOfInstant(this.p.clock.now().toISOString());
  }
}
