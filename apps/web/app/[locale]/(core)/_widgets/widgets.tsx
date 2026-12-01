'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@biovigil/ui';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useSession } from '../_shell/session';
import type { WidgetProps } from '../_shell/widget-registry';
import { documentsApi } from '../documents/_lib/api-client';
import { canSignStep, nextPendingStep } from '../documents/_lib/progress';
import {
  DeadlineCountdown,
  ErrorAlert,
  Loading,
  useApi,
  useDateTime,
} from '../documents/_components/common';
import { workApi } from '../tasks/_lib/work-api';
import {
  complianceRate,
  dueWithin,
  overdueByModule,
  daysSince,
  pendingSignaturesOlderThan,
} from './indicators';

/** Cadre commun d'un widget (région nommée par son titre). */
function WidgetCard({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const titleId = `widget-${id.replace(/\./g, '-')}-title`;
  return (
    <Card aria-labelledby={titleId} data-widget={id} className="h-full">
      <CardHeader>
        <CardTitle id={titleId}>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-border-strong bg-muted px-4 py-4 text-center text-sm">
      {children}
    </p>
  );
}

/** Lien localisé (sans dépendre de la navigation de Next dans les tests unitaires). */
function LocalLink({ href, children }: { href: string; children: ReactNode }) {
  const locale = useLocale();
  return (
    <a href={`/${locale}${href}`} className="text-sm font-medium text-primary-strong underline">
      {children}
    </a>
  );
}

/** Échéances à J-5 et en retard. */
export function DeadlinesWidget({ now }: WidgetProps) {
  const t = useTranslations('core.widgets.deadlines');
  const tw = useTranslations('core.work.deadlines');
  const format = useDateTime();
  const deadlines = useApi(() => workApi.deadlines({ status: ['open'] }), []);
  const items = dueWithin(deadlines.data?.items ?? [], now, 5).slice(0, 8);
  return (
    <WidgetCard id="core.deadlines" title={t('title')} description={t('description')}>
      {deadlines.loading && !deadlines.data ? <Loading /> : null}
      {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
      {deadlines.data ? (
        items.length === 0 ? (
          <Empty>{t('empty')}</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 text-sm">
                <DeadlineCountdown dueAt={d.dueAt} />
                <code>{d.rule}</code>
                <span className="text-muted-foreground">{format(d.dueAt)}</span>
              </li>
            ))}
          </ul>
        )
      ) : null}
      <LocalLink href="/deadlines">{tw('title')}</LocalLink>
    </WidgetCard>
  );
}

/** Documents dont l'étape de signature en attente revient à l'utilisateur. */
export function ToSignWidget(_props: WidgetProps) {
  const t = useTranslations('core.widgets.toSign');
  const { state } = useSession();
  const me = state.status === 'ready' ? state.me : undefined;
  const docs = useApi(() => documentsApi.listDocuments({ status: ['in_review'], limit: 100 }), []);
  const mine = (docs.data?.items ?? []).filter((d) =>
    canSignStep(me, nextPendingStep(d.currentVersion)),
  );
  return (
    <WidgetCard id="core.toSign" title={t('title')} description={t('description')}>
      {docs.loading && !docs.data ? <Loading /> : null}
      {docs.error ? <ErrorAlert error={docs.error} /> : null}
      {docs.data ? (
        mine.length === 0 ? (
          <Empty>{t('empty')}</Empty>
        ) : (
          <ul className="flex flex-col gap-2 text-sm" data-testid="to-sign-list">
            {mine.slice(0, 8).map((d) => (
              <li key={d.id}>
                <LocalLink href={`/documents/${d.id}`}>
                  {t('item', { number: d.number, title: d.title })}
                </LocalLink>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </WidgetCard>
  );
}

/** Notifications non lues. */
export function NotificationsWidget(_props: WidgetProps) {
  const t = useTranslations('core.widgets.notifications');
  const format = useDateTime();
  const inbox = useApi(() => workApi.inbox(), []);
  const unread = (inbox.data?.items ?? []).filter((n) => !n.readAt);
  return (
    <WidgetCard id="core.notifications" title={t('title')}>
      {inbox.loading && !inbox.data ? <Loading /> : null}
      {inbox.error ? <ErrorAlert error={inbox.error} /> : null}
      {inbox.data ? (
        <>
          <p className="text-sm font-medium" data-testid="unread-count">
            {t('unread', { count: unread.length })}
          </p>
          {unread.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm">
              {unread.slice(0, 3).map((n) => (
                <li key={n.id}>
                  <span className="text-muted-foreground">{format(n.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      <LocalLink href="/notifications">{t('open')}</LocalLink>
    </WidgetCard>
  );
}

/** Documents récents. */
export function RecentDocumentsWidget(_props: WidgetProps) {
  const t = useTranslations('core.widgets.recent');
  const docs = useApi(() => documentsApi.listDocuments({ limit: 5 }), []);
  const items = docs.data?.items ?? [];
  return (
    <WidgetCard id="core.recent" title={t('title')}>
      {docs.loading && !docs.data ? <Loading /> : null}
      {docs.error ? <ErrorAlert error={docs.error} /> : null}
      {docs.data ? (
        items.length === 0 ? (
          <Empty>{t('empty')}</Empty>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {items.map((d) => (
              <li key={d.id}>
                <LocalLink href={`/documents/${d.id}`}>
                  {t('item', { number: d.number, title: d.title })}
                </LocalLink>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </WidgetCard>
  );
}

function Indicator({
  label,
  value,
  testId,
  failed,
}: {
  label: string;
  value: string;
  testId: string;
  /** Libellé d'échec : rendu visible (texte, pas seulement la couleur) quand le contrôle a échoué. */
  failed?: string | undefined;
}) {
  return (
    <div className={`rounded-md border p-3 ${failed ? 'border-danger' : 'border-border'}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold" data-testid={testId}>
        {value}
      </dd>
      {failed ? (
        <dd className="mt-1 text-sm font-semibold text-danger" data-testid={`${testId}-failed`}>
          {failed}
        </dd>
      ) : null}
    </div>
  );
}

/** Indicateurs de l'AQ (écran E2). */
export function QaIndicatorsWidget({ now }: WidgetProps) {
  const t = useTranslations('core.widgets.qa');
  const tm = useTranslations('core.work.modules');
  const locale = useLocale();
  const deadlines = useApi(() => workApi.deadlines({ status: ['open', 'met', 'missed'] }), []);
  const qa = useApi(() => workApi.qaIndicators(), []);
  const formatDateTime = useDateTime();
  const items = deadlines.data?.items ?? [];
  const percent = (r: ReturnType<typeof complianceRate>) =>
    r
      ? new Intl.NumberFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', {
          style: 'percent',
          maximumFractionDigits: 0,
        }).format(r.rate)
      : t('noData');
  const overdue = overdueByModule(items, now);
  return (
    <WidgetCard id="core.qa" title={t('title')} description={t('description')}>
      {deadlines.loading && !deadlines.data ? <Loading /> : null}
      {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
      {deadlines.data ? (
        <>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Indicator
              label={t('compliance30')}
              value={percent(complianceRate(items, now, 30))}
              testId="qa-compliance-30"
            />
            <Indicator
              label={t('compliance90')}
              value={percent(complianceRate(items, now, 90))}
              testId="qa-compliance-90"
            />
            <Indicator
              label={t('pendingSignatures')}
              value={String(pendingSignaturesOlderThan(items, now, 3))}
              testId="qa-pending-signatures"
            />
            <Indicator
              label={t('chain')}
              value={
                qa.data
                  ? qa.data.lastChainVerification
                    ? formatDateTime(qa.data.lastChainVerification.at)
                    : t('never')
                  : t('unavailable')
              }
              failed={qa.data?.lastChainVerification?.ok === false ? t('failed') : undefined}
              testId="qa-chain"
            />
            <Indicator
              label={t('restore')}
              value={
                qa.data
                  ? qa.data.lastRestoreTest
                    ? t('restoreDays', { days: daysSince(qa.data.lastRestoreTest.at, now) })
                    : t('never')
                  : t('unavailable')
              }
              failed={qa.data?.lastRestoreTest?.ok === false ? t('failed') : undefined}
              testId="qa-restore"
            />
            <Indicator
              label={t('imports')}
              value={qa.data ? String(qa.data.pendingImportItems) : t('unavailable')}
              testId="qa-imports"
            />
          </dl>
          {qa.error ? <ErrorAlert error={qa.error} /> : null}
          <div>
            <h3 className="text-sm font-semibold">{t('overdueByModule')}</h3>
            {overdue.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('noOverdue')}</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-3 text-sm" data-testid="qa-overdue">
                {overdue.map((o) => (
                  <li key={o.module}>
                    {t('moduleCount', { module: tm(o.module), count: o.count })}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </WidgetCard>
  );
}
