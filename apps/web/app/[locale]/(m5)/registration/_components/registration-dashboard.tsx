'use client';

import { M5_SCENARIOS, type M5Scenario } from '@biovigil/contracts/m5';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Link } from '../../../../../i18n/navigation';
import { m5Api, type M5Authorization } from '../../_lib/api-client';
import { authTone, displayedDue, milestoneTone, nextAction, ownerRole } from '../../_lib/model';
import {
  ErrorAlert,
  Loading,
  PageHeader,
  Pill,
  useApi,
  useFormatDate,
} from '../../_components/common';
import { M5Nav } from '../../_components/m5-nav';

/** Écran E1 « Tableau des homologations » : matrice, dossiers, prochains jalons, indicateurs. */
export function RegistrationDashboard() {
  const t = useTranslations('m5.registration');
  const ts = useTranslations('m5.subtypes');
  const tst = useTranslations('m5.statuses');
  const tm = useTranslations('m5.milestoneStatuses');
  const ta = useTranslations('m5.actions');
  const tr = useTranslations('m5.roles');
  const tk = useTranslations('m5.kpis');
  const fmt = useFormatDate();
  const id = useId();
  const [scenario, setScenario] = useState<M5Scenario>('D');
  const dash = useApi(() => m5Api.dashboard(scenario), [scenario]);
  const auths = useApi(() => m5Api.authorizations(), []);
  const products = useApi(() => m5Api.products(), []);
  const names = useMemo(() => {
    const m = new Map<string, { name: string; strengths: Map<string, string> }>();
    for (const p of products.data?.items ?? []) {
      m.set(p.id, {
        name: p.brandName,
        strengths: new Map(
          p.presentations.map((x) => [x.id, x.din ? `${x.strength} (DIN ${x.din})` : x.strength]),
        ),
      });
    }
    return m;
  }, [products.data]);
  const strengthOf = (a: M5Authorization) =>
    a.presentationIds
      .map((pid) => [...names.values()].find((n) => n.strengths.has(pid))?.strengths.get(pid))
      .filter(Boolean)
      .join(', ');

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={t('title')} intro={t('intro')} />
      <M5Nav current="registration" />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-scenario`} className="text-sm font-medium">
          {t('scenario')}
        </label>
        <select
          id={`${id}-scenario`}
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
      {dash.loading ? <Loading /> : null}
      {dash.error ? <ErrorAlert error={dash.error} /> : null}
      {dash.data ? (
        <>
          <section aria-labelledby={`${id}-kpis`}>
            <h2
              id={`${id}-kpis`}
              className="font-display text-xl font-semibold text-primary-strong"
            >
              {t('kpisTitle')}
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {dash.data.kpis
                .filter((k) =>
                  [
                    'AUTH_IN_REVIEW',
                    'AUTH_STD_EXCEEDED',
                    'CP_VARIANCE_DAYS',
                    'ALERTS_OPEN_BY_SEVERITY',
                  ].includes(k.code),
                )
                .map((k) => (
                  <li
                    key={k.code}
                    className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 shadow-card"
                    data-testid={`kpi-${k.code}`}
                  >
                    <p className="text-xs text-muted-foreground">
                      {tk(k.code as 'AUTH_IN_REVIEW')}
                    </p>
                    <p className="font-display text-3xl font-semibold text-primary-strong tabular-nums">
                      {k.value}
                    </p>
                  </li>
                ))}
            </ul>
          </section>
          <Table>
            <TableCaption>{t('matrixCaption')}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t('product')}</TableHead>
                {dash.data.matrix[0]?.cells.map((c) => (
                  <TableHead key={c.subtype} scope="col">
                    {ts(c.subtype)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {dash.data.matrix.map((row) => (
                <TableRow key={row.productId}>
                  <TableHead scope="row">
                    <Link
                      href={`/registration/products/${row.productId}`}
                      className="font-semibold text-primary-strong underline"
                    >
                      {names.get(row.productId)?.name ?? t('unknownProduct')}
                    </Link>
                  </TableHead>
                  {row.cells.map((c) => (
                    <TableCell key={c.subtype}>
                      {c.status ? (
                        <Pill tone={authTone(c.status)}>{tst(c.status)}</Pill>
                      ) : (
                        t('none')
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <section aria-labelledby={`${id}-ms`}>
            <h2 id={`${id}-ms`} className="font-display text-xl font-semibold text-primary-strong">
              {t('nextMilestones')}
            </h2>
            <ul className="flex flex-col gap-1">
              {dash.data.nextMilestones.map((m) => (
                <li key={m.milestoneId} className="flex gap-2 text-sm">
                  <span className="font-mono">{m.planCode}</span>
                  <span>{fmt(m.forecastEndDate)}</span>
                  <Pill tone={milestoneTone(m.status)}>{tm(m.status)}</Pill>
                  {m.critical ? <span>{t('critical')}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
      {auths.error ? <ErrorAlert error={auths.error} /> : null}
      {auths.data ? (
        <Table data-testid="dossiers">
          <TableCaption>{t('dossiersCaption')}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t('cols.subtype')}</TableHead>
              <TableHead scope="col">{t('cols.strength')}</TableHead>
              <TableHead scope="col">{t('cols.status')}</TableHead>
              <TableHead scope="col">{t('cols.due')}</TableHead>
              <TableHead scope="col">{t('cols.owner')}</TableHead>
              <TableHead scope="col">{t('cols.next')}</TableHead>
              <TableHead scope="col">{t('cols.fee')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {auths.data.items.map((a) => {
              const due = displayedDue(a);
              const next = nextAction(a.status);
              return (
                <TableRow key={a.id}>
                  <TableCell>
                    <Link
                      href={`/registration/authorizations/${a.id}`}
                      className="font-semibold text-primary-strong underline"
                    >
                      {ts(a.subtype)}
                    </Link>
                  </TableCell>
                  <TableCell>{strengthOf(a) || t('none')}</TableCell>
                  <TableCell>
                    <Pill tone={authTone(a.status)}>{tst(a.status)}</Pill>
                  </TableCell>
                  <TableCell>
                    {due ? t(`due.${due.kind}`, { date: fmt(due.at) }) : t('none')}
                  </TableCell>
                  <TableCell>{tr(ownerRole(a.subtype))}</TableCell>
                  <TableCell>{next ? ta(next) : t('none')}</TableCell>
                  <TableCell>
                    {a.feeExpectedCad ? t('fee', { amount: a.feeExpectedCad }) : t('none')}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
    </div>
  );
}
