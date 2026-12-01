'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DependencyList,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@biovigil/ui';
import { BarChart, DefinitionTooltip, LineChart } from '@biovigil/ui';
import { useSession } from '../../../(core)/_shell/session';
import type { M8DashboardData, M8MetricDefinitionData, StatsFilters } from '../_lib/api-client';
import { m8Api } from '../_lib/api-client';
import { chartKind, isEmptySeries, toChartSeries, type SeriesTranslator } from '../_lib/chart-data';

/** État d'un chargement. */
export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Charge une ressource et la recharge à la demande. */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    ref.current().then(
      (v) => {
        if (cancelled) return;
        setData(v);
        setError(undefined);
        setLoading(false);
      },
      (e: unknown) => {
        if (cancelled) return;
        setError(e);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dépendances fournies par l'appelant
  }, [tick, ...deps]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, loading, reload };
}

/** Traducteur de séries adossé à `useTranslations('m8')`. */
export function useSeriesTranslator(): SeriesTranslator {
  const t = useTranslations('m8');
  return { has: (k) => t.has(k as never), text: (k) => t(k as never) };
}

/** Chargement, erreur et réessai d'une ressource. */
export function AsyncBoundary<T>({
  state,
  children,
}: {
  state: AsyncState<T>;
  children: (data: T) => ReactNode;
}) {
  const t = useTranslations('m8.ui');
  if (state.loading && state.data === undefined) {
    return (
      <p role="status" aria-live="polite">
        {t('loading')}
      </p>
    );
  }
  if (state.error || state.data === undefined) {
    return (
      <div role="alert" className="rounded-md border border-danger bg-danger-soft p-3 text-danger">
        <p>{t('error')}</p>
        <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={state.reload}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  return <>{children(state.data)}</>;
}

/** Premier jour du mois, il y a `months` mois (dates civiles locales). */
function firstOfMonth(offsetMonths: number): string {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() + offsetMonths, 1))
    .toISOString()
    .slice(0, 10);
}

/** Filtres initiaux : les six derniers mois jusqu'à aujourd'hui, granularité mensuelle. */
export function defaultFilters(): StatsFilters {
  return {
    from: firstOfMonth(-5),
    to: new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()))
      .toISOString()
      .slice(0, 10),
    granularity: 'month',
  };
}

/** Bandeau de filtres commun (§9) : période, comparaison, granularité et filtres de dimensions. */
export function FiltersBar({
  initial,
  dimensions,
  onApply,
}: {
  initial: StatsFilters;
  dimensions: readonly ('presentationId' | 'substanceId' | 'ruleCode')[];
  onApply: (f: StatsFilters) => void;
}) {
  const t = useTranslations('m8');
  const [f, setF] = useState<StatsFilters>(initial);
  const set = (k: keyof StatsFilters) => (e: { target: { value: string } }) =>
    setF((cur) => ({ ...cur, [k]: e.target.value }));
  const input =
    'mt-1 block w-full min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus';
  return (
    <form
      aria-labelledby="stats-filters-legend"
      className="rounded-md border border-border bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onApply(f);
      }}
    >
      <h2 id="stats-filters-legend" className="mb-2 text-sm font-semibold">
        {t('filters.legend')}
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="text-sm">
          {t('filters.from')}
          <input type="date" required className={input} value={f.from} onChange={set('from')} />
        </label>
        <label className="text-sm">
          {t('filters.to')}
          <input type="date" required className={input} value={f.to} onChange={set('to')} />
        </label>
        <label className="text-sm">
          {t('filters.compareFrom')}
          <input
            type="date"
            className={input}
            value={f.compareFrom ?? ''}
            onChange={set('compareFrom')}
          />
        </label>
        <label className="text-sm">
          {t('filters.compareTo')}
          <input
            type="date"
            className={input}
            value={f.compareTo ?? ''}
            onChange={set('compareTo')}
          />
        </label>
        <label className="text-sm">
          {t('filters.granularity')}
          <select className={input} value={f.granularity} onChange={set('granularity')}>
            {(['week', 'month', 'quarter', 'year'] as const).map((g) => (
              <option key={g} value={g}>
                {t(`granularity.${g}`)}
              </option>
            ))}
          </select>
        </label>
        {dimensions.map((d) => (
          <label key={d} className="text-sm">
            {t(`filters.${d}`)}
            <input type="text" className={input} value={f[d] ?? ''} onChange={set(d)} />
          </label>
        ))}
      </div>
      <Button type="submit" className="mt-3">
        {t('filters.apply')}
      </Button>
    </form>
  );
}

/** Carte d'un indicateur : titre, infobulle « Définition », graphique accessible, détail. */
export function MetricCard({
  def,
  data,
  filters,
}: {
  def: M8MetricDefinitionData;
  data: M8DashboardData['sections'][number]['metrics'][number];
  filters: StatsFilters;
}) {
  const t = useTranslations('m8');
  const locale = useLocale() as 'fr' | 'en';
  const tr = useSeriesTranslator();
  const router = useRouter();
  const session = useSession();
  const canDrill =
    def.hasDrilldown &&
    session.state.status === 'ready' &&
    session.state.permissions.has('m8.drilldown.read');
  const labels = {
    dataTable: t('chart.dataTable'),
    unavailable: t('ui.unavailable'),
    legend: t('chart.legend'),
    keyboardHint: t('chart.keyboardHint'),
    category: t('chart.category'),
  };
  const title = def.title[locale];
  const Chart = chartKind(def.unit) === 'line' ? LineChart : BarChart;
  const anySuppressed = data.suppressed.some(Boolean);
  const drill = async () => {
    try {
      const link = await m8Api.drilldown(def.code, filters.from, filters.to);
      router.push(`/${locale}${link.href}`);
    } catch {
      // Droit refusé par le module source : aucun lien n'est suivi.
    }
  };
  return (
    <article
      className="space-y-2"
      data-testid={`metric-${def.code}`}
      aria-label={`${def.code} ${title}`}
    >
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-lg font-semibold text-primary-strong">
          {def.code} — {title}
        </h3>
        <DefinitionTooltip
          info={{
            code: def.code,
            version: def.version,
            title,
            formula: def.formula[locale],
            source: def.source[locale],
            period: t(`period.${def.periodKind === 'at_date' ? 'at_date' : def.periodKind}`),
            exclusions: def.exclusions[locale],
            hash: def.hashSha256.slice(0, 12),
            statusLabel: t(`definition.status.${def.status}`),
          }}
          labels={{
            button: t('definition.button'),
            formula: t('definition.formula'),
            source: t('definition.source'),
            period: t('definition.period'),
            exclusions: t('definition.exclusions'),
            version: t('definition.version'),
            hash: t('definition.hash'),
          }}
        />
      </header>
      {isEmptySeries(data) ? (
        <p className="text-sm text-muted-foreground">{t('ui.noData')}</p>
      ) : (
        <Chart title={title} series={toChartSeries(data.series, tr)} labels={labels} />
      )}
      {data.comparison ? (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-primary">
            {t('ui.comparison')}
          </summary>
          <Chart
            title={`${title} — ${t('ui.comparison')}`}
            series={toChartSeries(data.comparison, tr)}
            labels={labels}
          />
        </details>
      ) : null}
      {anySuppressed ? (
        <p className="text-xs text-muted-foreground">
          {t('ui.suppressedNote', { threshold: data.smallCell.threshold })}
        </p>
      ) : null}
      {data.ignoredFilters.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {t('ui.ignoredFilters', { filters: data.ignoredFilters.join(', ') })}
        </p>
      ) : null}
      {canDrill ? (
        <Button type="button" variant="secondary" size="sm" onClick={() => void drill()}>
          {t('ui.drilldown')}
        </Button>
      ) : null}
    </article>
  );
}
