/**
 * Couverture des fenêtres de recherche (lot M3-05 ; REQ-M3-001, REQ-M3-008) : pour une substance,
 * chaque source dotée d'une requête (API ou import manuel) doit être couverte **sans écart** par
 * les exécutions `completed` (toutes versions de stratégie). `gaps` = union des écarts par
 * source (attendu : `[]`).
 *
 * @packageDocumentation
 */
import type { IsoDate, RequestContext, UUID } from '@biovigil/contracts';
import { addDays, coverageGaps, m3CoverageQuerySchema, type M3Interval } from '@biovigil/contracts/m3';
import { parseM3Input, type M3Platform } from '../common/platform.js';
import type { RunRow } from '../store/model.js';
import type { M3Store } from '../store/store.js';

/** Fusionne des intervalles (bornes incluses, contigus fusionnés). */
export function mergeIntervals(list: readonly M3Interval[]): M3Interval[] {
  const sorted = [...list].sort((a, b) => a.from.localeCompare(b.from));
  const out: M3Interval[] = [];
  for (const i of sorted) {
    const last = out.at(-1);
    if (last && i.from <= addDays(last.to, 1)) {
      if (i.to > last.to) last.to = i.to;
    } else out.push({ ...i });
  }
  return out;
}

/** Couverture d'une substance. */
export interface CoverageResult {
  intervals: M3Interval[];
  gaps: M3Interval[];
  bySource: { sourceId: UUID; sourceCode: string; intervals: M3Interval[]; gaps: M3Interval[]; runs: RunRow[] }[];
}

/** Service de couverture. */
export class CoverageService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  /** `GET /coverage?substanceId&from&to`. */
  async get(ctx: RequestContext, query: unknown): Promise<CoverageResult> {
    const q = parseM3Input(m3CoverageQuerySchema, query);
    await this.p.authz.assert(ctx, 'm3.run.read');
    return this.compute(q.substanceId as UUID, q.from, q.to);
  }

  /** Calcul (sans contrôle d'accès ; synthèse de période, tableau de bord). */
  async compute(substanceId: UUID, from: IsoDate, to: IsoDate): Promise<CoverageResult> {
    const strategies = (await this.store.list('strategies', { substanceId })).filter(
      (s) => !s.deletedAt && (s.status === 'active' || s.status === 'retired'),
    );
    const ids = new Set(strategies.map((s) => s.id));
    const sourceIds = new Set<UUID>();
    for (const s of strategies) {
      for (const q of await this.store.list('queries', { strategyId: s.id })) {
        if (!q.deletedAt) sourceIds.add(q.sourceId);
      }
    }
    const bySource: CoverageResult['bySource'] = [];
    for (const sourceId of sourceIds) {
      const source = await this.store.get('sources', sourceId);
      if (!source || source.accessMode === 'manual_review') continue;
      const runs = (await this.store.list('runs', { sourceId, status: 'completed' }))
        .filter((r) => ids.has(r.strategyId) && r.splitParentRunId === null)
        .sort((a, b) => a.windowFrom.localeCompare(b.windowFrom));
      const intervals = mergeIntervals(runs.map((r) => ({ from: r.windowFrom, to: r.windowTo })))
        .filter((i) => i.to >= from && i.from <= to)
        .map((i) => ({ from: i.from < from ? from : i.from, to: i.to > to ? to : i.to }));
      bySource.push({ sourceId, sourceCode: source.code, intervals, gaps: coverageGaps(runs, from, to), runs });
    }
    const gaps = bySource.length === 0 ? [{ from, to }] : mergeIntervals(bySource.flatMap((s) => s.gaps));
    const intervals = mergeIntervals(bySource.flatMap((s) => s.intervals));
    return { intervals, gaps, bySource };
  }
}
