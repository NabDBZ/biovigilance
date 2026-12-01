'use client';

import {
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { m6Api } from '../../_lib/api-client';
import {
  BoardSection,
  ErrorAlert,
  Loading,
  M6Nav,
  PageHeader,
  fieldClass,
  labelClass,
  useApi,
  useAuthorityLabel,
} from '../../_components/common';

/** Période par défaut : les 12 derniers mois. */
function defaultPeriod(): { from: string; to: string } {
  const now = new Date();
  return {
    from: new Date(now.getTime() - 365 * 86_400_000).toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}

/** Écran « Tableau de bord » : indicateurs de la période et éléments à suivre. */
export function DashboardScreen() {
  const t = useTranslations('m6.dashboard');
  const tb = useTranslations('m6.board');
  const authority = useAuthorityLabel();
  const uid = useId();
  const [period, setPeriod] = useState(defaultPeriod);
  const [draft, setDraft] = useState(period);
  const data = useApi(() => m6Api.dashboard(period.from, period.to), [period.from, period.to]);
  const pct = (v: number) => t('percent', { value: Math.round(v * 1000) / 10 });
  const kpi = (label: string, value: string, testId: string) => (
    <div key={testId} className="rounded-md border border-border-strong p-3" data-testid={testId}>
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M6Nav current="dashboard" />
      <form
        className="flex flex-wrap items-end gap-3"
        aria-label={t('kpis')}
        onSubmit={(e) => {
          e.preventDefault();
          setPeriod(draft);
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-from`} className={labelClass}>
            {t('from')}
          </label>
          <input
            id={`${uid}-from`}
            type="date"
            className={fieldClass}
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-to`} className={labelClass}>
            {t('to')}
          </label>
          <input
            id={`${uid}-to`}
            type="date"
            className={fieldClass}
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            required
          />
        </div>
        <Button type="submit" variant="secondary">
          {t('apply')}
        </Button>
      </form>
      {data.loading ? <Loading /> : null}
      {data.error ? <ErrorAlert error={data.error} /> : null}
      {data.data ? (
        <>
          <section aria-labelledby={`${uid}-k`} className="flex flex-col gap-2">
            <h2 id={`${uid}-k`} className="font-display text-xl font-semibold text-primary-strong">
              {t('kpis')}
            </h2>
            <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {kpi(
                t('median'),
                data.data.medianSendToHcReceiptMinutes === null
                  ? t('noData')
                  : t('medianValue', { minutes: data.data.medianSendToHcReceiptMinutes }),
                'kpi-median',
              )}
              {kpi(t('rejection'), pct(data.data.hcValidationRejectionRate), 'kpi-rejection')}
              {kpi(t('overdueAcks'), String(data.data.overdueAcknowledgements), 'kpi-overdue')}
              {kpi(t('manualNoProof'), String(data.data.manualSendsWithoutProof), 'kpi-manual')}
              {kpi(t('certs'), String(data.data.certificatesExpiringWithin60Days), 'kpi-certs')}
              {kpi(
                t('beforeDeadline'),
                pct(data.data.sentBeforeUpstreamDeadlineRate),
                'kpi-before',
              )}
              {kpi(t('channelsDown'), String(data.data.channelsDown), 'kpi-down')}
            </dl>
          </section>
          <Table data-testid="by-authority">
            <TableCaption>{t('byAuthority')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{tb('kinds.submission')}</TableHead>
                <TableHead scope="col">{t('month')}</TableHead>
                <TableHead scope="col">{t('count')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.transmissionsByAuthorityMonth.map((r) => (
                <TableRow key={`${r.authority}-${r.month}`}>
                  <TableCell>{authority(r.authority)}</TableCell>
                  <TableCell>{r.month}</TableCell>
                  <TableCell>{r.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-sm">
            <a
              className="font-semibold text-primary-strong underline"
              href={m6Api.exportUrl(
                'csv',
                `${period.from}T00:00:00.000Z`,
                `${period.to}T23:59:59.999Z`,
              )}
            >
              {t('export')}
            </a>
          </p>
        </>
      ) : null}
      <section aria-labelledby={`${uid}-b`} className="flex flex-col gap-2">
        <h2 id={`${uid}-b`} className="font-display text-xl font-semibold text-primary-strong">
          {t('boardTitle')}
        </h2>
        <BoardSection caption={t('boardTitle')} />
      </section>
    </div>
  );
}
