'use client';

import {
  Badge,
  buttonClasses,
  EmptyState,
  ICON_PROPS,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '../../../../../i18n/navigation';
import { m4Api, type M4WorkItem } from '../_lib/api-client';
import {
  CountdownLabel,
  ErrorAlert,
  Loading,
  PageHeader,
  Section,
  useApi,
  useFormatDateTime,
} from './common';

type Kind = 'recall' | 'shortage' | 'complaint' | 'rsd_incident';

/** Tableau des dossiers : état, échéance (compte à rebours), responsable, prochaine action. */
function WorkTable({ items, caption }: { items: M4WorkItem[]; caption: string }) {
  const t = useTranslations('m4');
  return (
    <Table data-testid="work-items">
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>{t('table.dossier')}</TableHead>
          <TableHead>{t('table.status')}</TableHead>
          <TableHead>{t('table.deadline')}</TableHead>
          <TableHead>{t('table.owner')}</TableHead>
          <TableHead>{t('table.nextAction')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.length === 0 ? (
          <TableRow>
            <TableCell colSpan={5}>
              <EmptyState size="compact" title={t('table.empty')} />
            </TableCell>
          </TableRow>
        ) : (
          items.map((i) => (
            <TableRow key={i.id} className="align-top">
              <TableHead
                scope="row"
                className="h-auto py-3 font-normal whitespace-normal text-foreground"
              >
                <span className="block text-sm text-muted-foreground">{t(`kinds.${i.kind}`)}</span>
                {i.kind === 'recall' ? (
                  <Link
                    href={`/m4/recalls/${i.id}`}
                    className="font-mono font-semibold text-primary-strong underline"
                  >
                    {i.number}
                  </Link>
                ) : (
                  <span className="font-mono font-semibold">{i.number}</span>
                )}
              </TableHead>
              <TableCell>
                <Badge tone="neutral" icon>
                  {t(`statuses.${i.status}` as 'statuses.decided')}
                </Badge>
              </TableCell>
              <TableCell>
                {i.deadline ? (
                  <span className="flex flex-col gap-1">
                    <span className="text-sm font-semibold">
                      {t(`rules.${i.deadline.rule}` as 'rules.M4_RECALL_HC_INITIAL_24H')}
                    </span>
                    <CountdownLabel dueAt={i.deadline.dueAt} hourly={i.deadline.hourly} />
                  </span>
                ) : (
                  '—'
                )}
              </TableCell>
              <TableCell>{t(`roles.${i.ownerRole}` as 'roles.qa')}</TableCell>
              <TableCell className="font-semibold">
                {t(`actions.${i.nextAction}` as 'actions.none')}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

/** E1-E2 : tableau de bord de conformité et file de travail ; filtre par nature (écrans E3, E8, E10). */
export function WorkQueueScreen({ kind }: { kind?: Kind }) {
  const t = useTranslations('m4');
  const items = useApi(() => m4Api.workItems(), []);
  const dash = useApi(() => m4Api.dashboard(), []);
  const title = kind ? t(`screens.${kind}.title`) : t('screens.dashboard.title');
  const list = (items.data?.items ?? []).filter((i) => !kind || i.kind === kind);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader title={title} intro={t('screens.dashboard.intro')} />
      {!kind && dash.data ? (
        <Section title={t('screens.dashboard.indicators')}>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="indicators">
            {dash.data.indicators.map((x) => (
              <li
                key={x.key}
                className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 shadow-card"
              >
                <span className="text-sm font-semibold text-muted-foreground">
                  {t(`indicators.${x.key}` as 'indicators.recalls.open')}
                </span>
                <span className="font-display text-3xl font-semibold text-primary-strong tabular-nums">
                  {x.value}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {!kind ? (
        <nav aria-label={t('full.links.title')}>
          <ul
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
            data-testid="m4-links"
          >
            {(
              [
                ['complaintNew', '/m4/complaints/new'],
                ['hhaNew', '/m4/hha/new'],
                ['incidentNew', '/m4/rsd/new'],
                ['forecast', '/m4/forecast'],
                ['noSale', '/m4/no-sale'],
                ['counts', '/m4/rsd/counts'],
                ['registers', '/m4/rsd/registers'],
                ['imports', '/m4/imports'],
                ['settings', '/m4/settings'],
              ] as const
            ).map(([key, href]) => (
              <li key={key}>
                <Link
                  href={href}
                  className={buttonClasses('secondary', 'md', 'w-full justify-between')}
                >
                  {t(`full.links.${key}`)}
                  <ArrowRight {...ICON_PROPS} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <Section title={t('screens.dashboard.queue')}>
        {items.loading ? <Loading /> : null}
        {items.error ? <ErrorAlert error={items.error} /> : null}
        {items.data ? <WorkTable items={list} caption={title} /> : null}
      </Section>
    </div>
  );
}

/** E5 : poste de commande d'un rappel (classe, état, comptes à rebours, rapports à SC, verrou). */
export function RecallScreen({ id }: { id: string }) {
  const t = useTranslations('m4');
  const fmt = useFormatDateTime();
  const recall = useApi(() => m4Api.recall(id), [id]);
  const r = recall.data;
  const commsSent = r?.hcReports.some((h) => h.type === 'comms_prelaunch' && h.sentAt) ?? false;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {recall.loading ? <Loading /> : null}
      {recall.error ? <ErrorAlert error={recall.error} /> : null}
      {r ? (
        <>
          <PageHeader
            title={t('recall.title', { number: r.number })}
            intro={t('recall.intro', {
              cls: r.recallClass,
              status: t(`statuses.${r.status}` as 'statuses.decided'),
            })}
          />
          <Section title={t('recall.deadlines')}>
            <ul className="flex flex-col gap-2" data-testid="recall-deadlines">
              {r.deadlines.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3">
                  <span className="min-w-64">
                    {t(`rules.${d.rule}` as 'rules.M4_RECALL_HC_INITIAL_24H')}
                  </span>
                  {d.status === 'open' || d.status === 'missed' ? (
                    <CountdownLabel dueAt={d.dueAt} hourly={d.rule.endsWith('H')} />
                  ) : (
                    <span>{t('recall.met', { at: fmt(d.metAt) })}</span>
                  )}
                </li>
              ))}
            </ul>
          </Section>
          <Section title={t('recall.reports')}>
            <ul className="flex flex-col gap-1">
              {r.hcReports.map((h) => (
                <li key={h.id}>
                  {t(`reportTypes.${h.type}` as 'reportTypes.initial_24h')} —{' '}
                  {h.sentAt ? t('recall.sent', { at: fmt(h.sentAt) }) : t('recall.pending')}
                </li>
              ))}
            </ul>
          </Section>
          <Section title={t('recall.launch')}>
            <p>
              {t('recall.owner')} : {t('roles.qa')}
            </p>
            {commsSent ? null : (
              <p
                role="note"
                className="rounded-md border border-danger p-3 text-sm"
                data-testid="launch-lock"
              >
                {t('errors.M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY')}
              </p>
            )}
            <button
              type="button"
              disabled={!commsSent || r.status !== 'ready_to_launch'}
              className="w-fit rounded-md border border-border px-4 py-2 disabled:opacity-60"
            >
              {t('recall.launchButton')}
            </button>
          </Section>
        </>
      ) : null}
    </div>
  );
}
