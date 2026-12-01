'use client';

/**
 * Tableau de bord de conformité (lot M1-31, §9.10, REQ-M1-035) : taux de déclaration à temps contre
 * la cible interne, retards par cause, cas à J-5 et J-2, ponctualité des partenaires, suivis,
 * volume par canal, situations spéciales ; avertissement si l'inscription au BGRPC n'est pas
 * configurée (REQ-M1-018). Aucune PII.
 */
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  FilterBar,
  ICON_PROPS,
  KpiTile,
  Section,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import {
  AlarmClock,
  Baby,
  CalendarClock,
  Hourglass,
  ListChecks,
  Pill,
  Radio,
  Target,
} from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { m1Api } from '../_lib/api-client';
import { ErrorText, Field, PvPage, Status, inputClass, useApi, useM1T } from './common';

const pct = (n: number | undefined) => (n === undefined ? '—' : `${Math.round(n * 100)} %`);
const GROUPS = ['month', 'product', 'din', 'source', 'partner', 'rule'] as const;

/** Écran du tableau de bord. */
export function DashboardScreen() {
  const t = useM1T('m1.dashboard');
  const id = useId();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today);
  const [groupBy, setGroupBy] = useState<(typeof GROUPS)[number]>('month');
  const [applied, setApplied] = useState({ from, to, groupBy });
  const ready = useApi(() => m1Api.readiness(), []);
  const data = useApi(
    () => m1Api.compliance(applied.from, applied.to, applied.groupBy),
    [applied.from, applied.to, applied.groupBy],
  );
  const apply = (e: FormEvent) => {
    e.preventDefault();
    setApplied({ from, to, groupBy });
  };
  const d = data.data;
  const tm = useM1T('m1');
  return (
    <PvPage title={t('title')} description={t('description')}>
      {ready.data && !ready.data.ready ? (
        <Callout tone="warning" role="note" data-testid="readiness-warning">
          {t('notReady', { missing: ready.data.missing.join(', ') })}
        </Callout>
      ) : null}
      <form onSubmit={apply}>
        <FilterBar label={t('filtersLabel')} actions={<Button type="submit">{t('apply')}</Button>}>
          <Field id={`${id}-a`} label={t('from')}>
            <input
              id={`${id}-a`}
              type="date"
              className={inputClass}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              required
            />
          </Field>
          <Field id={`${id}-b`} label={t('to')}>
            <input
              id={`${id}-b`}
              type="date"
              className={inputClass}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
            />
          </Field>
          <Field id={`${id}-g`} label={t('groupBy')}>
            <select
              id={`${id}-g`}
              className={inputClass}
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}
            >
              {GROUPS.map((g) => (
                <option key={g} value={g}>
                  {t(`groups.${g}`)}
                </option>
              ))}
            </select>
          </Field>
        </FilterBar>
      </form>
      <Status loading={data.loading && !d} error={data.error} />
      {d ? (
        <>
          <section aria-label={t('kpisLabel')} data-testid="kpis">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
              <KpiTile
                icon={<Target {...ICON_PROPS} />}
                label={t('target')}
                value={pct(d.targetOnTimeRate)}
              />
              <KpiTile
                tone={d.dueSoon.atJ5 > 0 ? 'warning' : 'success'}
                icon={<CalendarClock {...ICON_PROPS} />}
                label={t('dueJ5')}
                value={<span data-testid="due-j5">{d.dueSoon.atJ5}</span>}
              />
              <KpiTile
                tone={d.dueSoon.atJ2 > 0 ? 'danger' : 'success'}
                icon={<AlarmClock {...ICON_PROPS} />}
                label={t('dueJ2')}
                value={<span data-testid="due-j2">{d.dueSoon.atJ2}</span>}
              />
              <KpiTile
                icon={<ListChecks {...ICON_PROPS} />}
                label={t('openFollowUps')}
                value={d.openFollowUps}
              />
              <KpiTile
                icon={<Baby {...ICON_PROPS} />}
                label={t('pregnancies')}
                value={d.pregnanciesInFollowUp}
              />
              <KpiTile
                icon={<Pill {...ICON_PROPS} />}
                label={t('controlled')}
                value={d.controlledSubstanceCases}
              />
            </div>
          </section>
          <Table>
            <TableCaption>{t('caption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t('group')}</TableHead>
                <TableHead>{t('reportable')}</TableHead>
                <TableHead>{t('onTime')}</TableHead>
                <TableHead>{t('rate')}</TableHead>
                <TableHead>{t('late')}</TableHead>
                <TableHead>{t('median')}</TableHead>
                <TableHead>{t('ackRejection')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.groups.map((g) => (
                <TableRow key={g.key} data-testid="group-row">
                  <TableCell className="font-mono">{g.key}</TableCell>
                  <TableCell>{g.reportable}</TableCell>
                  <TableCell>{g.submittedOnTime}</TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        g.onTimeRate !== undefined && g.onTimeRate < d.targetOnTimeRate
                          ? 'danger'
                          : 'success'
                      }
                    >
                      {pct(g.onTimeRate)}
                    </Badge>
                  </TableCell>
                  <TableCell>{g.late}</TableCell>
                  <TableCell>{g.medianDay0ToSubmissionDays ?? '—'}</TableCell>
                  <TableCell>{pct(g.ackRejectionRate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Section id={`${id}-causes`} title={t('causes')} icon={<Hourglass {...ICON_PROPS} />}>
              {d.lateCauses.length === 0 ? (
                <EmptyState size="compact" illustration="done" title={t('noLate')} />
              ) : (
                <ul data-testid="causes" className="flex flex-col divide-y divide-border">
                  {d.lateCauses.map((c) => (
                    <li key={c.cause} className="flex flex-wrap justify-between gap-2 py-2">
                      <span className="font-semibold">{t(`causesNames.${c.cause}`)}</span>
                      <Badge tone="danger">
                        {c.count} · {t('lateDays', { n: c.lateDays })}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section id={`${id}-channels`} title={t('channels')} icon={<Radio {...ICON_PROPS} />}>
              <ul className="flex flex-col divide-y divide-border">
                {d.volumeByChannel.map((c) => (
                  <li key={c.channel} className="flex justify-between gap-2 py-2">
                    <span>{tm(`channels.${c.channel}`)}</span>
                    <span className="font-semibold tabular-nums">{c.count}</span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </>
      ) : null}
      {ready.error ? <ErrorText error={ready.error} /> : null}
    </PvPage>
  );
}
