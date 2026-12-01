'use client';

import { Badge, PageHeader } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import type { M8Dashboard } from '@biovigil/contracts/m8';
import { m8Api, type StatsFilters } from '../_lib/api-client';
import { AsyncBoundary, FiltersBar, MetricCard, defaultFilters, useApi } from './common';

const DIMENSIONS: Record<M8Dashboard, readonly ('presentationId' | 'substanceId' | 'ruleCode')[]> =
  {
    products: ['presentationId', 'substanceId'],
    protocols: ['substanceId'],
    compliance: ['ruleCode'],
  };

/** Écrans E1 (produits), E2 (protocoles) et E3 (conformité) : sections, indicateurs, filtres communs. */
export function DashboardScreen({ dashboard }: { dashboard: M8Dashboard }) {
  const t = useTranslations('m8');
  const locale = useLocale();
  const [filters, setFilters] = useState<StatsFilters>(defaultFilters);
  const defs = useApi(() => m8Api.metrics(), []);
  const data = useApi(
    () => m8Api.dashboard(dashboard, filters),
    [dashboard, JSON.stringify(filters)],
  );
  const byCode = useMemo(
    () => new Map((defs.data?.items ?? []).map((d) => [d.code, d])),
    [defs.data],
  );
  const asOf = data.data
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'America/Toronto',
      }).format(new Date(data.data.asOf))
    : '';

  return (
    <div className="space-y-6">
      <PageHeader
        title={t(`screens.${dashboard}.title`)}
        description={
          <span className="flex flex-col gap-2">
            <span>{t(`screens.${dashboard}.intro`)}</span>
            <span className="text-sm">
              <Badge tone="info" icon>
                {t('ui.readOnly')}
              </Badge>
            </span>
          </span>
        }
      />
      <FiltersBar initial={filters} dimensions={DIMENSIONS[dashboard]} onApply={setFilters} />
      <AsyncBoundary state={data}>
        {(view) => (
          <div className="space-y-8">
            <p className="text-sm text-muted-foreground" data-testid="as-of">
              {t('ui.asOf', { asOf })}
            </p>
            {view.sections.map((section) => (
              <section
                key={section.section}
                aria-labelledby={`section-${section.section}`}
                className="space-y-4"
              >
                <h2
                  id={`section-${section.section}`}
                  className="font-display text-xl font-semibold text-primary-strong"
                >
                  {t(`sections.${section.section}` as never)}
                </h2>
                {section.unavailableReasonKey ? (
                  <p
                    role="note"
                    className="rounded-md border border-border bg-muted p-3 text-sm"
                    data-testid={`unavailable-${section.section}`}
                  >
                    {t(section.unavailableReasonKey.replace(/^m8\./, '') as never)}
                  </p>
                ) : null}
                {section.metrics.map((m) => {
                  const def = byCode.get(m.definition.code);
                  return def ? (
                    <MetricCard key={m.definition.code} def={def} data={m} filters={filters} />
                  ) : null;
                })}
              </section>
            ))}
            {view.references.map((r) => (
              <p key={r.href} className="text-sm">
                <a className="text-primary underline" href={`/${locale}${r.href}`}>
                  {t(r.labelKey.replace(/^m8\./, '') as never)}
                </a>
              </p>
            ))}
          </div>
        )}
      </AsyncBoundary>
    </div>
  );
}
