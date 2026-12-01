/**
 * Moteur pur de calcul des indicateurs de M8 (lot M8-03) : `compute(expr, faits, période)`.
 *
 * Sans horloge, sans base ni réseau : mêmes faits + même `asOf` + même expression = même
 * résultat (REQ-M8-012). Les faits sans PII viennent des projections d'événements (`ev.*`,
 * `state.*`) et des lectures d'agrégats (`pulledDay`).
 *
 * Visibilité des faits (reproductibilité) :
 * - fait d'événement ou d'état (sans `pulledDay`) : visible si `at` ≤ jour de `asOf` ;
 * - fait lu par agrégat : une opération **datée** (`sum`, `median`, `max`, `open_at_end`) n'utilise
 *   que la dernière lecture de ce type de fait à `asOf` ; une opération **« à date »** (`latest`,
 *   `latest_ratio_by`) utilise la dernière lecture à la fin de l'intervalle (et ≤ `asOf`) et rend
 *   `null` (« non disponible ») si aucune lecture n'existe encore.
 *
 * Clés de série : `value` (expression simple), valeur de la dimension (`breakdown`), clé de la
 * partie (`multi`), `partie:valeur` (`breakdown` dans un `multi`).
 *
 * @packageDocumentation
 */
import type { M8Condition, M8Expr, M8Fact, M8Granularity, M8Where } from '@biovigil/contracts/m8';
import { buckets, dayOfInstant, daysBetween, daysInclusive, type Bucket } from './intervals.js';

/** Cellule : valeur (`null` = non disponible) et, pour un rapport, numérateur et dénominateur. */
export interface Cell {
  value: number | null;
  numerator?: number;
  denominator?: number;
}

/** Série calculée : une cellule par intervalle. */
export interface ComputedSeries {
  key: string;
  cells: Cell[];
}

/** Résultat du moteur. */
export interface ComputeResult {
  buckets: Bucket[];
  series: ComputedSeries[];
}

/** Paramètres du calcul. */
export interface ComputeInput {
  expr: M8Expr;
  facts: readonly M8Fact[];
  /** Période (dates civiles HE) et granularité. */
  from: string;
  to: string;
  granularity?: M8Granularity;
  /** Instant de gel : seuls les faits connus à cet instant sont lus. */
  asOf: string;
}

interface Ctx {
  facts: readonly M8Fact[];
  asOfDay: string;
  /** Début et fin de la période entière (clés de ventilation). */
  periodFrom: string;
  periodTo: string;
}

type Named = Map<string, Cell>;

/** Contraintes de ventilation (`breakdown`) en cours : dimension = clé. */
type Extra = { by: string; key: string }[];

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Calcule la série d'un indicateur pour chaque intervalle de la période. */
export function compute(input: ComputeInput): ComputeResult {
  const bs = buckets(input.from, input.to, input.granularity ?? 'month');
  const ctx: Ctx = {
    facts: input.facts,
    asOfDay: dayOfInstant(input.asOf),
    periodFrom: input.from,
    periodTo: input.to,
  };
  const perBucket = bs.map((b) => evalNamed(input.expr, ctx, b, []));
  const keys: string[] = [];
  for (const named of perBucket) {
    for (const k of named.keys()) if (!keys.includes(k)) keys.push(k);
  }
  return {
    buckets: bs,
    series: keys.map((key) => ({
      key,
      cells: perBucket.map((n) => n.get(key) ?? { value: null }),
    })),
  };
}

// ─────────────────────────── Visibilité des faits ───────────────────────────

function kindsOf(fact: string | string[]): string[] {
  return Array.isArray(fact) ? fact : [fact];
}

/** Dernier jour de lecture ≤ `limit` pour un type de fait lu par agrégat (ou `null`). */
function latestPull(ctx: Ctx, kinds: string[], limit: string): string | null {
  let best: string | null = null;
  for (const f of ctx.facts) {
    if (
      f.pulledDay &&
      kinds.includes(f.kind) &&
      f.pulledDay <= limit &&
      (!best || f.pulledDay > best)
    ) {
      best = f.pulledDay;
    }
  }
  return best;
}

/** Faits visibles par une opération datée. */
function datedFacts(ctx: Ctx, kinds: string[]): M8Fact[] {
  const out: M8Fact[] = [];
  for (const kind of kinds) {
    const pull = latestPull(ctx, [kind], ctx.asOfDay);
    for (const f of ctx.facts) {
      if (f.kind !== kind) continue;
      if (f.pulledDay) {
        if (f.pulledDay === pull) out.push(f);
      } else if (f.at <= ctx.asOfDay) out.push(f);
    }
  }
  return out;
}

/** Faits de la dernière lecture à la fin de l'intervalle ; `null` si aucune lecture. */
function latestFacts(ctx: Ctx, kind: string, end: string): M8Fact[] | null {
  const limit = end < ctx.asOfDay ? end : ctx.asOfDay;
  const pull = latestPull(ctx, [kind], limit);
  if (!pull) return null;
  return ctx.facts.filter((f) => f.kind === kind && f.pulledDay === pull);
}

// ─────────────────────────── Conditions ───────────────────────────

function dimOf(f: M8Fact, key: string): unknown {
  return f.dims[key];
}

function matchCond(v: unknown, c: M8Condition): boolean {
  if (c === null) return v === null || v === undefined;
  if (typeof c === 'object') {
    if ('in' in c) return c.in.some((x) => x === v);
    if ('ne' in c) return v !== c.ne && !(c.ne === null && v === undefined);
    if ('nonEmpty' in c) return Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v !== '';
    if ('notNull' in c) return v !== null && v !== undefined;
  }
  return v === c;
}

function matches(f: M8Fact, where?: M8Where): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, c]) => matchCond(dimOf(f, k), c));
}

/** Date d'un fait pour une opération (`at` par défaut, `until`, ou une dimension date). */
function factDay(f: M8Fact, on?: string): string | null {
  if (!on || on === 'at') return f.at;
  if (on === 'until') return f.until ?? null;
  const v = f.dims[on];
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

const inBucket = (d: string | null, b: Bucket) => d !== null && d >= b.from && d <= b.to;

// ─────────────────────────── Évaluation ───────────────────────────

function single(cell: Cell): Named {
  return new Map([['value', cell]]);
}

function passExtra(f: M8Fact, extra: Extra): boolean {
  return extra.every(({ by, key }) => String(f.dims[by] ?? null) === key);
}

function weightedValues(facts: M8Fact[], measure: string, divideBy = 1): number[] {
  const out: number[] = [];
  for (const f of facts) {
    const v = f.dims[measure];
    if (typeof v !== 'number') continue;
    for (let i = 0; i < Math.max(1, f.count); i++) out.push(v / divideBy);
  }
  return out;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const hi = s[mid] ?? 0;
  return round6(s.length % 2 ? hi : ((s[mid - 1] ?? 0) + hi) / 2);
}

function evalNamed(expr: M8Expr, ctx: Ctx, b: Bucket, extra: Extra): Named {
  const pass = (f: M8Fact, where?: M8Where) => matches(f, where) && passExtra(f, extra);
  switch (expr.op) {
    case 'sum': {
      const facts = datedFacts(ctx, kindsOf(expr.fact)).filter(
        (f) => pass(f, expr.where) && inBucket(factDay(f, expr.on), b),
      );
      const total = facts.reduce((n, f) => n + (expr.useSum ? (f.sum ?? 0) : f.count), 0);
      return single({ value: round6(total) });
    }
    case 'open_at_end': {
      const facts = datedFacts(ctx, kindsOf(expr.fact)).filter(
        (f) => pass(f, expr.where) && f.at <= b.to && (!f.until || f.until > b.to),
      );
      return single({ value: facts.reduce((n, f) => n + f.count, 0) });
    }
    case 'median':
    case 'max': {
      const facts = datedFacts(ctx, kindsOf(expr.fact)).filter(
        (f) => pass(f, expr.where) && inBucket(factDay(f, expr.on), b),
      );
      const values = weightedValues(facts, expr.measure, expr.divideBy);
      const value =
        expr.op === 'median' ? median(values) : values.length ? Math.max(...values) : null;
      return single({ value });
    }
    case 'ratio': {
      const num = scalar2(expr.num, ctx, b, extra);
      const den = scalar2(expr.den, ctx, b, extra);
      if (num.value === null || den.value === null || den.value === 0) {
        return single({ value: null });
      }
      return single({
        value: round6((num.value / den.value) * (expr.scale ?? 1)),
        numerator: num.value,
        denominator: den.value,
      });
    }
    case 'breakdown': {
      const keys = expr.keys ?? discoverKeys(expr.expr, expr.by, ctx, extra);
      const out: Named = new Map();
      for (const key of keys) {
        const inner = evalNamed(expr.expr, ctx, b, [...extra, { by: expr.by, key }]);
        for (const [k, cell] of inner) out.set(k === 'value' ? key : `${key}:${k}`, cell);
      }
      return out;
    }
    case 'multi': {
      const out: Named = new Map();
      for (const part of expr.parts) {
        const inner = evalNamed(part.expr, ctx, b, extra);
        for (const [k, cell] of inner) out.set(k === 'value' ? part.key : `${part.key}:${k}`, cell);
      }
      return out;
    }
    case 'latest': {
      const facts = latestFacts(ctx, expr.fact, b.to);
      if (!facts) return single({ value: null });
      const sel = facts.filter((f) => pass(f, expr.where));
      const how = expr.value ?? 'count';
      if (how === 'count') return single({ value: sel.reduce((n, f) => n + f.count, 0) });
      if (how === 'sum')
        return single({ value: round6(sel.reduce((n, f) => n + (f.sum ?? 0), 0)) });
      if ('median' in how) return single({ value: median(weightedValues(sel, how.median)) });
      const values = weightedValues(sel, how.max);
      return single({ value: values.length ? Math.max(...values) : null });
    }
    case 'latest_ratio_by': {
      const facts = latestFacts(ctx, expr.fact, b.to);
      const out: Named = new Map();
      const codes = new Set<string>();
      for (const f of ctx.facts) {
        const v = f.dims[expr.by];
        if (
          f.kind === expr.fact &&
          f.pulledDay &&
          f.pulledDay <= ctx.asOfDay &&
          typeof v === 'string'
        ) {
          codes.add(v);
        }
      }
      for (const code of [...codes].sort()) {
        const sel = (facts ?? []).filter((f) => f.dims[expr.by] === code);
        const den = sel.reduce((n, f) => n + numDim(f, expr.den), 0);
        const num = sel.reduce((n, f) => n + numDim(f, expr.num), 0);
        out.set(
          code,
          !facts || sel.length === 0 || den === 0
            ? { value: null }
            : { value: round6(num / den), numerator: num, denominator: den },
        );
      }
      return out;
    }
    case 'runs_vs_expected':
      return runsVsExpected(expr.fact, expr.where, ctx, b);
    case 'exposure_rate': {
      const cases = scalar2(expr.cases, ctx, b, extra);
      const exposure = exposureFor(ctx, expr.exposure, b);
      if (cases.value === null || exposure === null || exposure === 0)
        return single({ value: null });
      return single({
        value: round6((cases.value / exposure) * expr.scale),
        numerator: cases.value,
        denominator: round6(exposure),
      });
    }
    case 'unavailable':
      return single({ value: null });
  }
}

function scalar2(expr: M8Expr, ctx: Ctx, b: Bucket, extra: Extra): Cell {
  return evalNamed(expr, ctx, b, extra).get('value') ?? { value: null };
}

function numDim(f: M8Fact, name: string): number {
  const v = f.dims[name];
  return typeof v === 'number' ? v : 0;
}

/** Valeurs distinctes d'une dimension parmi les faits qui satisfont une feuille de l'expression. */
function discoverKeys(expr: M8Expr, by: string, ctx: Ctx, extra: Extra): string[] {
  const keys = new Set<string>();
  const collect = (facts: M8Fact[], where?: M8Where, on?: string, dated = true) => {
    for (const f of facts) {
      if (!matches(f, where) || !passExtra(f, extra)) continue;
      if (dated) {
        const d = factDay(f, on);
        if (d === null || d < ctx.periodFrom || d > ctx.periodTo) continue;
      }
      const v = f.dims[by];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
        keys.add(String(v));
    }
  };
  const visit = (e: M8Expr) => {
    switch (e.op) {
      case 'sum':
      case 'median':
      case 'max':
        collect(datedFacts(ctx, kindsOf(e.fact)), e.where, e.on);
        break;
      case 'open_at_end':
        collect(datedFacts(ctx, kindsOf(e.fact)), e.where, undefined, false);
        break;
      case 'latest':
        for (const f of ctx.facts) {
          if (
            f.kind === e.fact &&
            f.pulledDay &&
            f.pulledDay <= ctx.asOfDay &&
            f.pulledDay <= ctx.periodTo
          ) {
            collect([f], e.where, undefined, false);
          }
        }
        break;
      case 'ratio':
        visit(e.num);
        visit(e.den);
        break;
      case 'breakdown':
        visit(e.expr);
        break;
      case 'multi':
        e.parts.forEach((p) => visit(p.expr));
        break;
      default:
        break;
    }
  };
  visit(expr);
  return [...keys].sort();
}

/**
 * Veille bibliographique (KPI-M8-043) : exécutions réalisées dans l'intervalle, exécutions
 * attendues (par stratégie : jours de l'intervalle ÷ fréquence, arrondi à l'entier inférieur) et
 * écart maximal entre deux exécutions réalisées consécutives d'une même stratégie.
 * `where.strategyStatus` (et `strategyId`, `substanceId`, `frequencyDays`) sélectionne les
 * stratégies ; les autres clés sélectionnent les exécutions comptées.
 */
function runsVsExpected(fact: string, where: M8Where | undefined, ctx: Ctx, b: Bucket): Named {
  const STRATEGY_KEYS = ['strategyStatus', 'strategyId', 'substanceId', 'frequencyDays'];
  const strategyWhere: M8Where = {};
  const runWhere: M8Where = {};
  for (const [k, c] of Object.entries(where ?? {})) {
    (STRATEGY_KEYS.includes(k) ? strategyWhere : runWhere)[k] = c;
  }
  const facts = datedFacts(ctx, [fact]);
  const strategies = new Map<string, number>();
  for (const f of facts) {
    const id = f.dims['strategyId'];
    const freq = f.dims['frequencyDays'];
    if (
      typeof id === 'string' &&
      typeof freq === 'number' &&
      freq > 0 &&
      matches(f, strategyWhere)
    ) {
      strategies.set(id, freq);
    }
  }
  let executed = 0;
  let expected = 0;
  let maxGap: number | null = null;
  const span = daysInclusive(b.from, b.to);
  for (const [id, freq] of strategies) {
    const days = facts
      .filter(
        (f) =>
          f.dims['strategyId'] === id &&
          matches(f, runWhere) &&
          inBucket(factDay(f, 'completedDay'), b),
      )
      .flatMap((f) => Array<string>(Math.max(1, f.count)).fill(factDay(f, 'completedDay') ?? ''))
      .sort();
    executed += days.length;
    expected += Math.floor(span / freq);
    for (let i = 1; i < days.length; i++) {
      const gap = daysBetween(days[i - 1] ?? '', days[i] ?? '');
      maxGap = maxGap === null ? gap : Math.max(maxGap, gap);
    }
  }
  const out: Named = new Map();
  out.set(
    'ratio',
    expected === 0
      ? { value: null }
      : { value: round6(executed / expected), numerator: executed, denominator: expected },
  );
  out.set('executed', { value: executed });
  out.set('expected', { value: expected });
  out.set('max_gap_days', { value: maxGap });
  return out;
}

/**
 * Exposition (patients-années) de l'intervalle : jeu **validé** qui couvre entièrement
 * l'intervalle, au prorata des jours (REQ-M8-011) ; sinon `null` (« non disponible »). Si
 * plusieurs jeux couvrent l'intervalle, le plus récent (début le plus tardif) est retenu.
 */
function exposureFor(ctx: Ctx, kind: string, b: Bucket): number | null {
  const facts = latestFacts(ctx, kind, ctx.asOfDay);
  if (!facts) return null;
  const covering = facts
    .filter((f) => {
      const end =
        typeof f.dims['periodEnd'] === 'string' ? (f.dims['periodEnd'] as string) : f.until;
      return (
        f.dims['validated'] === true &&
        f.at <= b.from &&
        !!end &&
        end >= b.to &&
        f.sum !== undefined
      );
    })
    .sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
  const f = covering[0];
  if (!f) return null;
  const end = typeof f.dims['periodEnd'] === 'string' ? f.dims['periodEnd'] : f.until;
  if (!end || f.sum === undefined) return null;
  return (f.sum * daysInclusive(b.from, b.to)) / daysInclusive(f.at, end);
}
