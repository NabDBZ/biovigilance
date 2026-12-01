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
import { useId, useState, type FormEvent } from 'react';
import { m5Api } from '../../_lib/api-client';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';

/** Écran E14 « Indicateurs et rapport mensuel » : VAN (référence, recalculée, écart), rapports. */
export function ReportingScreen() {
  const t = useTranslations('m5.reporting');
  const tsc = useTranslations('m5.npvScenarios');
  const trs = useTranslations('m5.reportStatuses');
  const fmt = useFormatDate();
  const id = useId();
  const [message, setMessage] = useState<string>();
  const runs = useApi(() => m5Api.npvRuns(), []);
  const reports = useApi(() => m5Api.reports(), []);
  const latest = runs.data?.items.find((r) => !r.isReference) ?? runs.data?.items[0];
  const reference = runs.data?.items.find((r) => r.isReference);

  async function recalc() {
    try {
      await m5Api.recalculate(t('recalcReason'));
      setMessage(t('recalcDone'));
      runs.reload();
    } catch {
      setMessage(t('failed'));
    }
  }

  async function generate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const period = String(new FormData(e.currentTarget).get('period'));
    try {
      await m5Api.generateReport(period);
      setMessage(t('generated', { period }));
      reports.reload();
    } catch {
      setMessage(t('failed'));
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <p className="rounded-md border border-warning/35 border-l-4 border-l-warning bg-warning-soft p-4">
        {t('caveat')}
      </p>
      <section aria-labelledby={`${id}-npv`} className="flex flex-col gap-3">
        <h2 id={`${id}-npv`} className="font-display text-xl font-semibold text-primary-strong">
          {t('npvTitle')}
        </h2>
        {runs.loading ? <Loading /> : null}
        {runs.error ? <ErrorAlert error={runs.error} /> : null}
        {latest ? (
          <>
            <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">{t('reference')}</dt>
                <dd className="font-display text-2xl font-semibold text-primary-strong tabular-nums">
                  {t('musd', { v: (reference ?? latest).baseNpv.toFixed(2) })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t('current')}</dt>
                <dd
                  className="font-display text-2xl font-semibold text-primary-strong tabular-nums"
                  data-testid="npv-current"
                >
                  {t('musd', { v: latest.baseNpv.toFixed(2) })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t('delta')}</dt>
                <dd
                  className="font-display text-2xl font-semibold text-primary-strong tabular-nums"
                  data-testid="npv-delta"
                >
                  {t('musd', { v: latest.deltaVsReference.toFixed(2) })}
                </dd>
              </div>
            </dl>
            <Table>
              <TableCaption>{t('scenariosCaption', { date: fmt(latest.createdAt) })}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t('cols.scenario')}</TableHead>
                  <TableHead scope="col">{t('cols.npv')}</TableHead>
                  <TableHead scope="col">{t('cols.trough')}</TableHead>
                  <TableHead scope="col">{t('cols.payback')}</TableHead>
                  <TableHead scope="col">{t('cols.ebitda')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {latest.scenarios.map((s) => (
                  <TableRow key={s.name}>
                    <TableHead scope="row">{tsc(s.name)}</TableHead>
                    <TableCell>{s.npv.toFixed(2)}</TableCell>
                    <TableCell>{s.trough.toFixed(2)}</TableCell>
                    <TableCell>{s.paybackYear ?? '—'}</TableCell>
                    <TableCell>{s.ebitda2033.toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        ) : null}
        <div>
          <Button type="button" onClick={() => void recalc()}>
            {t('recalc')}
          </Button>
        </div>
      </section>
      <section aria-labelledby={`${id}-rep`} className="flex flex-col gap-3">
        <h2 id={`${id}-rep`} className="font-display text-xl font-semibold text-primary-strong">
          {t('reportsTitle')}
        </h2>
        <form onSubmit={generate} className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-period`} className="text-sm font-medium">
              {t('period')}
            </label>
            <input
              id={`${id}-period`}
              name="period"
              type="month"
              required
              className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </div>
          <Button type="submit">{t('generate')}</Button>
        </form>
        {reports.error ? <ErrorAlert error={reports.error} /> : null}
        <ul className="flex flex-col gap-2" data-testid="reports">
          {(reports.data?.items ?? []).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-mono">{r.period}</span>
              <Pill
                tone={r.status === 'approved' || r.status === 'distributed' ? 'success' : 'info'}
              >
                {trs(r.status)}
              </Pill>
              <a
                href={m5Api.reportPdfUrl(r.id)}
                className="font-semibold text-primary-strong underline"
              >
                {t('pdf', { period: r.period })}
              </a>
            </li>
          ))}
        </ul>
      </section>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}
