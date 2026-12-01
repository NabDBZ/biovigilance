'use client';

import { M5_SCENARIOS, type M5Scenario } from '@biovigil/contracts/m5';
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
import { useId, useMemo, useState, type FormEvent } from 'react';
import { m5Api, type M5Milestone } from '../../_lib/api-client';
import { ganttScale, milestoneTone, signedDays } from '../../_lib/model';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';

/** Écran E4 « Ligne du temps » : Gantt accessible (barres + tableau équivalent), saisie de prévision. */
export function TimelineScreen() {
  const t = useTranslations('m5.timeline');
  const tm = useTranslations('m5.milestoneStatuses');
  const fmt = useFormatDate();
  const id = useId();
  const [scenario, setScenario] = useState<M5Scenario>('D');
  const [message, setMessage] = useState<string>();
  const baselines = useApi(() => m5Api.baselines(scenario), [scenario]);
  const baseline = baselines.data?.find((b) => b.status === 'frozen') ?? baselines.data?.at(-1);
  const ms = useApi(
    () => (baseline ? m5Api.milestones(baseline.id) : Promise.resolve([] as M5Milestone[])),
    [baseline?.id],
  );
  const list = useMemo(() => ms.data ?? [], [ms.data]);
  const scale = useMemo(
    () =>
      ganttScale(
        list.flatMap((m) =>
          [m.baseStartDate, m.baseEndDate, m.forecastEndDate, m.actualEndDate].filter(
            (x): x is string => Boolean(x),
          ),
        ),
      ),
    [list],
  );

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await m5Api.patchMilestone(String(f.get('milestone')), {
        forecastEndDate: String(f.get('date')),
        reason: String(f.get('reason')),
      });
      setMessage(t('form.saved'));
      ms.reload();
    } catch {
      setMessage(t('form.failed'));
    }
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-sc`} className="text-sm font-medium">
          {t('scenario')}
        </label>
        <select
          id={`${id}-sc`}
          value={scenario}
          onChange={(e) => setScenario(e.target.value as M5Scenario)}
          className="w-40 min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {M5_SCENARIOS.map((s) => (
            <option key={s} value={s}>
              {t('scenarioOption', { scenario: s })}
            </option>
          ))}
        </select>
      </div>
      {baselines.error ? <ErrorAlert error={baselines.error} /> : null}
      {ms.loading ? <Loading /> : null}
      {baseline ? (
        <p className="text-sm">
          {t('baseline', {
            name: baseline.name,
            version: baseline.version,
            status: t(`baselineStatus.${baseline.status}`),
          })}
        </p>
      ) : (
        <p className="text-sm">{t('noBaseline')}</p>
      )}
      <section aria-labelledby={`${id}-gantt`} className="flex flex-col gap-2">
        <h2 id={`${id}-gantt`} className="font-display text-xl font-semibold text-primary-strong">
          {t('ganttTitle')}
        </h2>
        <p className="text-xs text-muted-foreground">{t('legend')}</p>
        <ul
          aria-describedby={`${id}-gantt-desc`}
          className="flex flex-col gap-1"
          data-testid="gantt"
        >
          {list.map((m) => {
            const start = m.baseStartDate ?? m.baseEndDate;
            const cur = m.actualEndDate ?? m.forecastEndDate ?? m.baseEndDate;
            const left = scale.pct(start);
            const baseW = Math.max(0.5, scale.pct(m.baseEndDate) - left);
            const curW = Math.max(0.5, scale.pct(cur) - left);
            return (
              <li key={m.id} className="grid grid-cols-[6rem_1fr] items-center gap-2 text-xs">
                <span className="font-mono">
                  {m.planCode}
                  {m.critical ? t('criticalMark') : ''}
                </span>
                <span
                  className="relative h-5 rounded bg-muted"
                  aria-label={t('barLabel', {
                    code: m.planCode,
                    base: fmt(m.baseEndDate),
                    current: fmt(cur),
                    variance: signedDays(m.varianceDays),
                  })}
                  role="img"
                >
                  <span
                    className="absolute top-0 h-2 rounded bg-neutral-400"
                    style={{ left: `${left}%`, width: `${baseW}%` }}
                  />
                  <span
                    className={`absolute bottom-0 h-3 rounded ${m.varianceDays > 0 ? 'bg-amber-700' : 'bg-sky-800'}`}
                    style={{ left: `${left}%`, width: `${curW}%` }}
                  />
                </span>
              </li>
            );
          })}
        </ul>
        <p id={`${id}-gantt-desc`} className="sr-only">
          {t('ganttDescription')}
        </p>
      </section>
      <Table data-testid="milestones-table">
        <TableCaption>{t('tableCaption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('cols.code')}</TableHead>
            <TableHead scope="col">{t('cols.name')}</TableHead>
            <TableHead scope="col">{t('cols.base')}</TableHead>
            <TableHead scope="col">{t('cols.forecast')}</TableHead>
            <TableHead scope="col">{t('cols.actual')}</TableHead>
            <TableHead scope="col">{t('cols.variance')}</TableHead>
            <TableHead scope="col">{t('cols.status')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((m) => (
            <TableRow key={m.id}>
              <TableHead scope="row" className="font-mono">
                {m.planCode}
              </TableHead>
              <TableCell>{m.name}</TableCell>
              <TableCell>{fmt(m.baseEndDate)}</TableCell>
              <TableCell>{fmt(m.forecastEndDate)}</TableCell>
              <TableCell>{fmt(m.actualEndDate)}</TableCell>
              <TableCell>{t('days', { n: signedDays(m.varianceDays) })}</TableCell>
              <TableCell>
                <Pill tone={milestoneTone(m.status)}>{tm(m.status)}</Pill>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {list.length > 0 ? (
        <form
          onSubmit={submit}
          className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 shadow-card"
          aria-labelledby={`${id}-form`}
        >
          <h2 id={`${id}-form`} className="font-display text-xl font-semibold text-primary-strong">
            {t('form.title')}
          </h2>
          <label htmlFor={`${id}-m`} className="text-sm font-medium">
            {t('form.milestone')}
          </label>
          <select
            id={`${id}-m`}
            name="milestone"
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {list.map((m) => (
              <option key={m.id} value={m.id}>
                {m.planCode}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-d`} className="text-sm font-medium">
            {t('form.date')}
          </label>
          <input
            id={`${id}-d`}
            name="date"
            type="date"
            required
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          <label htmlFor={`${id}-r`} className="text-sm font-medium">
            {t('form.reason')}
          </label>
          <input
            id={`${id}-r`}
            name="reason"
            required
            minLength={3}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-foreground hover:border-primary focus-visible:border-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          <Button type="submit">{t('form.submit')}</Button>
          {message ? (
            <p role="status" className="text-sm">
              {message}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
