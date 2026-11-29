/**
 * Tableau de bord et indicateurs de M3 (lot M3-15 ; spec §9) :
 * - `GET /dashboard` (route locale, demande §4) : un **dossier** par élément suivi — stratégie,
 *   exécution, notice à trier (L1, L2), cas, synthèse de période, source locale — avec son état,
 *   son échéance ouverte (compte à rebours calculé par l'écran), le responsable (rôle) et la
 *   prochaine action ; calendrier de couverture par substance × source (exécutions réalisées et
 *   attendues, écarts) ;
 * - `GET /kpis?from&to&substanceId` : indicateurs du §9 (rapports numérateur / dénominateur ;
 *   délais médians exprimés en heures dans `numerator`, `denominator` = nombre de mesures).
 *
 * Aucune PII : identifiants, codes, titres d'articles (métadonnées publiques), comptes.
 *
 * @packageDocumentation
 */
import type { DeadlineView, IsoDate, RequestContext, UUID } from '@biovigil/contracts';
import { addDays, m3KpiQuerySchema, torontoDateOf } from '@biovigil/contracts/m3';
import { openDeadlines } from '../common/deadlines.js';
import { m3Ref, parseM3Input, todayHe, type M3Platform } from '../common/platform.js';
import type { CoverageService } from '../coverage/coverage.service.js';
import type { LocalSourceService } from '../local-sources/local-source.service.js';
import type { QcService } from '../qc/qc.service.js';
import type { RunService } from '../runs/run.service.js';
import type { ScreeningService } from '../screening/l1/screening.service.js';
import type { M3Store } from '../store/store.js';

/** Nature d'un dossier suivi. */
export type DossierKind =
  | 'strategy'
  | 'run'
  | 'screening_l1'
  | 'screening_l2'
  | 'case'
  | 'period_summary'
  | 'local_source';

/** Dossier du tableau de bord. */
export interface DashboardItem {
  kind: DossierKind;
  id: UUID;
  substanceId: UUID | null;
  label: string;
  state: string;
  dueAt: string | null;
  deadlineStatus: DeadlineView['status'] | null;
  ownerRole: string;
  /** Clé i18n `m3.actions.<code>`. */
  nextAction: string;
  href: string;
}

/** Couverture d'une paire substance × source. */
export interface CalendarRow {
  substanceId: UUID;
  sourceId: UUID;
  sourceCode: string;
  frequencyDays: number;
  runs: { id: UUID; windowFrom: IsoDate; windowTo: IsoDate; status: string }[];
  gaps: { from: IsoDate; to: IsoDate }[];
  nextExpected: IsoDate | null;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round(
    s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2,
  );
};
const hours = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3_600_000;

/** Service du tableau de bord. */
export class DashboardService {
  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
    private readonly deps: {
      runs: RunService;
      coverage: CoverageService;
      screening: ScreeningService;
      localSources: LocalSourceService;
      qc: QcService;
    },
  ) {}

  private async deadline(type: string, id: UUID, rule: string) {
    return (await openDeadlines(this.p, m3Ref(type, id), rule))[0];
  }

  /** `GET /dashboard`. */
  async overview(ctx: RequestContext, opts: { days?: number } = {}) {
    await this.p.authz.assert(ctx, 'm3.kpi.read');
    const today = todayHe(this.p);
    const from = addDays(today, -(opts.days ?? 90));
    const items: DashboardItem[] = [];
    // Stratégies : brouillons, revues, approbations, revue périodique.
    for (const s of await this.store.list('strategies')) {
      if (s.deletedAt || s.status === 'retired') continue;
      const dl = await this.deadline('m3_lit_strategy', s.id, 'M3_LIT_STRATEGY_REVIEW');
      const next = {
        draft: 'submit_strategy',
        in_review: 'approve_strategy',
        approved: 'await_effective_date',
        active: 'review_strategy',
        retired: 'none',
      }[s.status];
      items.push({
        kind: 'strategy',
        id: s.id,
        substanceId: s.substanceId,
        label: `v${s.version}`,
        state: s.status,
        dueAt: dl?.dueAt ?? null,
        deadlineStatus: dl?.status ?? null,
        ownerRole: s.status === 'in_review' ? 'pv_head' : 'pv_specialist',
        nextAction: next,
        href: `/m3/strategies/${s.id}`,
      });
    }
    // Exécutions en attente, en échec ou en cours.
    for (const r of await this.store.list('runs')) {
      if (r.splitParentRunId !== null || r.status === 'completed' || r.status === 'cancelled')
        continue;
      const strategy = await this.store.get('strategies', r.strategyId);
      const dl = await this.deadline('m3_lit_run', r.id, 'M3_LIT_MANUAL_IMPORT');
      items.push({
        kind: 'run',
        id: r.id,
        substanceId: strategy?.substanceId ?? null,
        label: `${r.windowFrom} → ${r.windowTo}`,
        state: r.status,
        dueAt: dl?.dueAt ?? null,
        deadlineStatus: dl?.status ?? null,
        ownerRole: 'pv_specialist',
        nextAction:
          r.status === 'manual_pending'
            ? 'import_results'
            : r.status === 'failed'
              ? 'retry_run'
              : 'monitor_run',
        href: `/m3/runs/${r.id}`,
      });
    }
    // Files de tri.
    const system = ctx;
    for (const level of ['L1', 'L2'] as const) {
      const queue = await this.deps.screening.queue(system, { level }).catch(() => []);
      for (const q of queue) {
        items.push({
          kind: level === 'L1' ? 'screening_l1' : 'screening_l2',
          id: q.articleId,
          substanceId: q.substanceId,
          label: q.title,
          state: level === 'L1' ? 'to_screen_l1' : 'to_screen_l2',
          dueAt: q.dueAt,
          deadlineStatus: q.dueAt ? 'open' : null,
          ownerRole: 'pv_specialist',
          nextAction: level === 'L1' ? 'screen_l1' : 'screen_l2',
          href: level === 'L1' ? '/m3/screening/l1' : `/m3/screening/l2/${q.articleId}`,
        });
      }
    }
    // Issues à confirmer et cas.
    for (const o of await this.store.list('outcomes')) {
      if (o.deletedAt) continue;
      const pending = o.confirmedAt === null;
      if (o.type !== 'valid_case' && !pending) continue;
      const dl = await this.deadline('m3_article_outcome', o.id, 'M3_LIT_CASE_HANDOFF');
      const state = pending ? 'outcomes_pending_qhp' : (o.handoffStatus ?? 'pending');
      const next = pending
        ? 'confirm_outcome'
        : o.handoffStatus === 'failed'
          ? 'retry_handoff'
          : o.handoffStatus === 'sent' && !o.m1CaseId
            ? 'await_m1_case'
            : 'none';
      if (!pending && next === 'none' && o.confirmedAt && torontoDateOf(o.confirmedAt) < from)
        continue;
      items.push({
        kind: 'case',
        id: o.id,
        substanceId: o.substanceId,
        label: `${o.type}${o.patientIndex ? ` #${o.patientIndex}` : ''}`,
        state,
        dueAt: dl?.dueAt ?? null,
        deadlineStatus: dl?.status ?? null,
        ownerRole: pending ? 'medical_reviewer' : 'pv_specialist',
        nextAction: next,
        href: `/m3/screening/l2/${o.articleId}`,
      });
    }
    // Synthèses de période.
    for (const s of await this.store.list('periodSummaries')) {
      const dl = await this.deadline('m3_period_summary', s.id, 'M3_LIT_PERIOD_SUMMARY');
      items.push({
        kind: 'period_summary',
        id: s.id,
        substanceId: s.substanceId,
        label: `${s.periodStart} → ${s.periodEnd}`,
        state: s.coverageOk ? 'ready' : 'coverage_gap',
        dueAt: dl?.dueAt ?? null,
        deadlineStatus: dl?.status ?? null,
        ownerRole: 'pv_specialist',
        nextAction: s.coverageOk ? 'none' : 'fix_coverage',
        href: '/m3/period-summary',
      });
    }
    // Sources locales.
    for (const l of await this.deps.localSources.localSources(ctx)) {
      if (!l.source.active) continue;
      items.push({
        kind: 'local_source',
        id: l.source.id,
        substanceId: null,
        label: l.source.name,
        state: l.lastReview ? 'reviewed' : 'never_reviewed',
        dueAt: l.dueAt,
        deadlineStatus: l.dueAt ? 'open' : null,
        ownerRole: 'pv_specialist',
        nextAction: 'review_issue',
        href: '/m3/local-sources',
      });
    }
    items.sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
    return { today, from, items, calendar: await this.calendar(from, today) };
  }

  /**
   * Calendrier de couverture (réalisées, attendues, écarts) par substance × source. Un écart n'est
   * compté que jusqu'à la dernière fenêtre attendue échue (`nextExpected` passé : retard).
   */
  async calendar(from: IsoDate, to: IsoDate): Promise<CalendarRow[]> {
    const rows: CalendarRow[] = [];
    for (const pair of await this.deps.runs.pairs()) {
      const strategies = new Set(
        (await this.store.list('strategies', { substanceId: pair.strategy.substanceId })).map(
          (s) => s.id,
        ),
      );
      const mine = (await this.store.list('runs', { sourceId: pair.source.id }))
        .filter(
          (r) => r.splitParentRunId === null && r.windowTo >= from && strategies.has(r.strategyId),
        )
        .sort((a, b) => a.windowFrom.localeCompare(b.windowFrom));
      const last = mine.filter((r) => r.status === 'completed').at(-1);
      const start =
        pair.strategy.effectiveFrom && pair.strategy.effectiveFrom > from
          ? pair.strategy.effectiveFrom
          : from;
      const nextExpected = last
        ? addDays(last.windowTo, pair.strategy.frequencyDays)
        : addDays(pair.strategy.effectiveFrom ?? to, pair.strategy.frequencyDays - 1);
      // Couverture exigée : jusqu'à la veille de la prochaine exécution si elle est échue.
      const required = nextExpected < to ? addDays(to, -1) : (last?.windowTo ?? addDays(start, -1));
      const cov =
        required >= start
          ? await this.deps.coverage.compute(pair.strategy.substanceId, start, required)
          : undefined;
      rows.push({
        substanceId: pair.strategy.substanceId,
        sourceId: pair.source.id,
        sourceCode: pair.source.code,
        frequencyDays: pair.strategy.frequencyDays,
        runs: mine.map((r) => ({
          id: r.id,
          windowFrom: r.windowFrom,
          windowTo: r.windowTo,
          status: r.status,
        })),
        gaps: cov?.bySource.find((b) => b.sourceId === pair.source.id)?.gaps ?? [],
        nextExpected,
      });
    }
    return rows;
  }

  /** `GET /kpis`. */
  async kpis(ctx: RequestContext, query: unknown) {
    const q = parseM3Input(m3KpiQuerySchema, query);
    await this.p.authz.assert(ctx, 'm3.kpi.read');
    const inRange = (iso: string | null) =>
      !!iso && torontoDateOf(iso as never) >= q.from && torontoDateOf(iso as never) <= q.to;
    const strategies = (await this.store.list('strategies')).filter(
      (s) => !q.substanceId || s.substanceId === q.substanceId,
    );
    const ids = new Set(strategies.map((s) => s.id));
    const runs = (await this.store.list('runs')).filter(
      (r) => ids.has(r.strategyId) && r.splitParentRunId === null && inRange(r.completedAt),
    );
    let onTime = 0;
    for (const r of runs) {
      const prev = (
        await this.store.list('runs', { sourceId: r.sourceId, status: 'completed' })
      ).filter(
        (x) => ids.has(x.strategyId) && x.windowTo === r.windowFrom && x.splitParentRunId === null,
      )[0];
      const dl = prev?.deadlineId
        ? (await this.p.deadlines.listForEntity(m3Ref('m3_lit_run', prev.id))).find(
            (d) => d.id === prev.deadlineId,
          )
        : undefined;
      if (!dl || (dl.status === 'met' && (dl.lateByMinutes ?? 0) === 0)) onTime += 1;
    }
    const retrieved = runs.reduce((n, r) => n + (r.retrievedCount ?? 0), 0);
    const fresh = runs.reduce((n, r) => n + (r.newCount ?? 0), 0);
    const dup = runs.reduce((n, r) => n + (r.duplicateCount ?? 0), 0);
    const substances = [...new Set(strategies.map((s) => s.substanceId))];
    let gapDays = 0;
    for (const sub of substances) {
      const c = await this.deps.coverage.compute(sub, q.from, q.to);
      gapDays += c.gaps.reduce(
        (n, g) => n + (Date.parse(g.to) - Date.parse(g.from)) / 86_400_000 + 1,
        0,
      );
    }
    const subSet = new Set(substances);
    const screenings = (await this.store.list('screenings')).filter(
      (s) => subSet.has(s.substanceId) && inRange(s.decidedAt),
    );
    const l1 = screenings.filter((s) => s.level === 'L1');
    const l1Delays: number[] = [];
    for (const s of l1) {
      const a = await this.store.get('articles', s.articleId);
      if (a) l1Delays.push(hours(a.firstRetrievedAt, s.decidedAt));
    }
    const toL2 = l1.filter(
      (s) => s.l1Decision === 'potential_icsr' || s.l1Decision === 'needs_full_text',
    ).length;
    const copies = await this.store.list('copies');
    const ftDelays = copies
      .filter((c) => c.requestedAt && c.receivedAt && inRange(c.receivedAt))
      .map((c) => hours(c.requestedAt as string, c.receivedAt as string));
    const outcomes = (await this.store.list('outcomes')).filter(
      (o) => subSet.has(o.substanceId) && !o.deletedAt && inRange(o.confirmedAt),
    );
    const cases = outcomes.filter((o) => o.type === 'valid_case');
    const handed = cases.filter((o) => o.handedOffAt && o.day0);
    const within2d = handed.filter(
      (o) => hours(`${o.day0}T00:00:00Z`, o.handedOffAt as string) <= 72,
    ).length;
    const month = q.to.slice(0, 7);
    const qc = await this.deps.qc.stats(month);
    const cost = Math.round(
      copies
        .filter((c) => c.cost && inRange(c.receivedAt ?? c.requestedAt))
        .reduce((n, c) => n + Number(c.cost), 0) * 100,
    );
    const k = (code: string, numerator: number, denominator: number, isRate = true) => ({
      code,
      numerator: Math.max(0, Math.round(numerator)),
      denominator: Math.max(0, Math.round(denominator)),
      rate: isRate && denominator > 0 ? Math.min(1, numerator / denominator) : null,
    });
    return {
      from: q.from,
      to: q.to,
      kpis: [
        k('runs_on_time', onTime, runs.length),
        k('coverage_gap_days', gapDays, substances.length, false),
        k('records_per_run', retrieved, runs.length, false),
        k('new_records', fresh, retrieved),
        k('duplicate_records', dup, retrieved),
        k('median_hours_retrieval_to_l1', median(l1Delays), l1Delays.length, false),
        k('l1_to_l2', toL2, l1.length),
        k('median_hours_fulltext', median(ftDelays), ftDelays.length, false),
        k('cases_handed_off_within_2d', within2d, handed.length),
        k('cases_created', cases.filter((o) => o.m1CaseId).length, cases.length),
        k(
          'signals_forwarded',
          outcomes.filter((o) => o.type === 'signal_candidate').length,
          outcomes.length,
        ),
        k('qc_disagreement', qc.disagreements, qc.reviewed),
        k('copy_cost_cents', cost, copies.length, false),
      ],
    };
  }
}
