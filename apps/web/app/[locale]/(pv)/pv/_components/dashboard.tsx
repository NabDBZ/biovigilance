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
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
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
  return (
    <PvPage title={t('title')}>
      {ready.data && !ready.data.ready ? (
        <p
          role="note"
          data-testid="readiness-warning"
          className="mb-3 rounded-lg border border-warning bg-warning-soft p-2"
        >
          {t('notReady', { missing: ready.data.missing.join(', ') })}
        </p>
      ) : null}
      <form onSubmit={apply} className="mb-4 flex flex-wrap items-end gap-3">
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
        <Button type="submit">{t('apply')}</Button>
      </form>
      <Status loading={data.loading && !d} error={data.error} />
      {d ? (
        <>
          <dl className="mb-4 grid gap-2 md:grid-cols-4" data-testid="kpis">
            <div>
              <dt>{t('target')}</dt>
              <dd>{pct(d.targetOnTimeRate)}</dd>
            </div>
            <div>
              <dt>{t('dueJ5')}</dt>
              <dd data-testid="due-j5">{d.dueSoon.atJ5}</dd>
            </div>
            <div>
              <dt>{t('dueJ2')}</dt>
              <dd data-testid="due-j2">{d.dueSoon.atJ2}</dd>
            </div>
            <div>
              <dt>{t('openFollowUps')}</dt>
              <dd>{d.openFollowUps}</dd>
            </div>
            <div>
              <dt>{t('pregnancies')}</dt>
              <dd>{d.pregnanciesInFollowUp}</dd>
            </div>
            <div>
              <dt>{t('controlled')}</dt>
              <dd>{d.controlledSubstanceCases}</dd>
            </div>
          </dl>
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
          <h2 className="mt-6 text-lg font-semibold">{t('causes')}</h2>
          {d.lateCauses.length === 0 ? (
            <p>{t('noLate')}</p>
          ) : (
            <ul data-testid="causes">
              {d.lateCauses.map((c) => (
                <li key={c.cause}>
                  {t(`causesNames.${c.cause}`)} : {c.count} ({t('lateDays', { n: c.lateDays })})
                </li>
              ))}
            </ul>
          )}
          <h2 className="mt-6 text-lg font-semibold">{t('channels')}</h2>
          <ul>
            {d.volumeByChannel.map((c) => (
              <li key={c.channel}>
                {c.channel} : {c.count}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {ready.error ? <ErrorText error={ready.error} /> : null}
    </PvPage>
  );
}
