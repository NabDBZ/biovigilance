'use client';

import {
  Badge,
  buttonClasses,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  DeadlineChip,
  EmptyState,
  ICON_PROPS,
  TONE_ICONS,
  TONE_SOFT,
  TONE_STRONG,
  type EmptyIllustration,
  type Tone,
} from '@biovigil/ui';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  FileClock,
  FileSignature,
  FileText,
  ShieldCheck,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useDeadlineText } from '../_home/deadline-label';
import { useSession } from '../_shell/session';
import type { WidgetProps } from '../_shell/widget-registry';
import { documentsApi } from '../documents/_lib/api-client';
import { canSignStep, nextPendingStep } from '../documents/_lib/progress';
import { ErrorAlert, Loading, useApi, useDateTime } from '../documents/_components/common';
import { workApi } from '../tasks/_lib/work-api';
import {
  complianceRate,
  dueWithin,
  overdueByModule,
  daysSince,
  moduleOfRule,
  pendingSignaturesOlderThan,
} from './indicators';

/** Lien localisé (sans dépendre de la navigation de Next dans les tests unitaires). */
function useHref() {
  const locale = useLocale();
  return (href: string) => `/${locale}${href}`;
}

/** Cadre commun d'un widget : carte « tiroir » nommée par son titre, icône, lien « Tout voir ». */
function WidgetCard({
  id,
  title,
  description,
  icon,
  more,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  icon: ReactNode;
  /** Lien vers l'écran complet (`href`, libellé). */
  more?: { href: string; label: string };
  children: ReactNode;
}) {
  const titleId = `widget-${id.replace(/\./g, '-')}-title`;
  const href = useHref();
  return (
    <Card aria-labelledby={titleId} data-widget={id} className="flex h-full flex-col">
      <CardHeader
        icon={icon}
        actions={
          more ? (
            <a href={href(more.href)} className={buttonClasses('ghost', 'sm')}>
              {more.label}
              <ArrowRight {...ICON_PROPS} />
            </a>
          ) : undefined
        }
      >
        <CardTitle id={titleId}>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function Empty({
  title,
  hint,
  illustration = 'done',
}: {
  title: string;
  hint?: string;
  illustration?: EmptyIllustration;
}) {
  return (
    <EmptyState
      size="compact"
      headingLevel={3}
      illustration={illustration}
      title={title}
      description={hint}
    />
  );
}

/** Ligne de liste cliquable d'un widget : icône, titre, précision, flèche. */
function ItemLink({
  href,
  title,
  detail,
  icon,
}: {
  href: string;
  title: ReactNode;
  detail?: ReactNode;
  icon: ReactNode;
}) {
  const to = useHref();
  return (
    <a
      href={to(href)}
      className="group flex min-h-12 items-center gap-3 rounded-md px-2 py-2 text-foreground no-underline transition-colors hover:bg-primary-soft/60"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-sunken text-primary-strong [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold text-primary-strong group-hover:underline">
          {title}
        </span>
        {detail ? <span className="text-sm text-muted-foreground">{detail}</span> : null}
      </span>
      <ArrowRight {...ICON_PROPS} className="size-5 shrink-0 text-primary" />
    </a>
  );
}

/** Nom en clair du module propriétaire d'une échéance (jamais le code de la règle). */
function useOwnerName() {
  const t = useTranslations();
  const tp = useTranslations('core.home.priorities');
  return (rule: string, module?: string) => {
    const owner = module ?? moduleOfRule(rule);
    if (!owner || owner === 'm0') return tp('platform');
    return (t as unknown as (k: string) => string)(`${owner}.nav.main`);
  };
}

/** Échéances des cinq prochains jours, retards compris, en langage clair. */
export function DeadlinesWidget({ now }: WidgetProps) {
  const t = useTranslations('core.widgets.deadlines');
  const tw = useTranslations('core.work.deadlines');
  const describe = useDeadlineText();
  const owner = useOwnerName();
  const deadlines = useApi(() => workApi.deadlines({ status: ['open'] }), []);
  const items = dueWithin(deadlines.data?.items ?? [], now, 5).slice(0, 6);
  return (
    <WidgetCard
      id="core.deadlines"
      title={t('title')}
      description={t('description')}
      icon={<CalendarClock {...ICON_PROPS} />}
      more={{ href: '/deadlines', label: tw('title') }}
    >
      {deadlines.loading && !deadlines.data ? <Loading /> : null}
      {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
      {deadlines.data ? (
        items.length === 0 ? (
          <Empty title={t('empty')} hint={t('emptyHint')} />
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="deadlines-list">
            {items.map((d) => {
              const text = describe(d.dueAt, now);
              const signature = d.rule === 'CORE_SIGNATURE_STEP';
              return (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2.5"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">
                      {signature ? t('signatureStep') : owner(d.rule, d.entity.module)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t('dueOn', { date: text.date })}
                    </span>
                  </span>
                  <DeadlineChip
                    urgency={text.urgency}
                    label={text.label}
                    dateTime={d.dueAt}
                    srLabel={text.sr}
                  />
                </li>
              );
            })}
          </ul>
        )
      ) : null}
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
    <WidgetCard
      id="core.toSign"
      title={t('title')}
      description={t('description')}
      icon={<FileSignature {...ICON_PROPS} />}
      more={{ href: '/documents', label: t('open') }}
    >
      {docs.loading && !docs.data ? <Loading /> : null}
      {docs.error ? <ErrorAlert error={docs.error} /> : null}
      {docs.data ? (
        mine.length === 0 ? (
          <Empty title={t('empty')} hint={t('emptyHint')} />
        ) : (
          <ul className="-mx-2 flex flex-col" data-testid="to-sign-list">
            {mine.slice(0, 6).map((d) => (
              <li key={d.id}>
                <ItemLink
                  href={`/documents/${d.id}`}
                  title={d.title}
                  detail={t('itemDetail', { number: d.number })}
                  icon={<FileClock {...ICON_PROPS} />}
                />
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
    <WidgetCard
      id="core.notifications"
      title={t('title')}
      description={t('description')}
      icon={<Bell {...ICON_PROPS} />}
      more={{ href: '/notifications', label: t('open') }}
    >
      {inbox.loading && !inbox.data ? <Loading /> : null}
      {inbox.error ? <ErrorAlert error={inbox.error} /> : null}
      {inbox.data ? (
        <>
          <p className="flex items-center gap-2" data-testid="unread-count">
            <Badge tone={unread.length > 0 ? 'info' : 'success'} icon>
              {t('unread', { count: unread.length })}
            </Badge>
          </p>
          {unread.length > 0 ? (
            <ul className="flex flex-col divide-y divide-border">
              {unread.slice(0, 3).map((n) => (
                <li key={n.id} className="flex flex-col gap-0.5 py-2">
                  <span className="line-clamp-2">{n.rendered}</span>
                  <span className="text-sm text-muted-foreground">{format(n.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title={t('emptyTitle')} hint={t('emptyHint')} illustration="inbox" />
          )}
        </>
      ) : null}
    </WidgetCard>
  );
}

/** Documents récents. */
export function RecentDocumentsWidget(_props: WidgetProps) {
  const t = useTranslations('core.widgets.recent');
  const docs = useApi(() => documentsApi.listDocuments({ limit: 5 }), []);
  const items = docs.data?.items ?? [];
  return (
    <WidgetCard
      id="core.recent"
      title={t('title')}
      description={t('description')}
      icon={<FileText {...ICON_PROPS} />}
      more={{ href: '/documents', label: t('open') }}
    >
      {docs.loading && !docs.data ? <Loading /> : null}
      {docs.error ? <ErrorAlert error={docs.error} /> : null}
      {docs.data ? (
        items.length === 0 ? (
          <Empty title={t('empty')} hint={t('emptyHint')} illustration="folder" />
        ) : (
          <ul className="-mx-2 flex flex-col">
            {items.map((d) => (
              <li key={d.id}>
                <ItemLink
                  href={`/documents/${d.id}`}
                  title={d.title}
                  detail={t('itemDetail', { number: d.number })}
                  icon={<FileText {...ICON_PROPS} />}
                />
              </li>
            ))}
          </ul>
        )
      ) : null}
    </WidgetCard>
  );
}

/** Petit indicateur : libellé, valeur, état (icône + texte quand le contrôle a échoué). */
function Indicator({
  label,
  value,
  testId,
  failed,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  testId: string;
  /** Libellé d'échec : rendu visible (texte, pas seulement la couleur) quand le contrôle a échoué. */
  failed?: string | undefined;
  tone?: Tone;
}) {
  const shown: Tone = failed ? 'danger' : tone;
  const Icon = TONE_ICONS[shown];
  // Les chiffres s'affichent en grand ; une phrase (« Jamais effectuée », une date) reste lisible.
  const numeric = /^[\d\s\u00a0\u202f%,.]+$/.test(value);
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-md border bg-surface p-3',
        failed ? 'border-danger' : 'border-border',
      )}
    >
      <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          numeric ? 'font-display text-3xl font-semibold tabular-nums' : 'text-lg font-semibold',
          shown === 'neutral' ? 'text-primary-strong' : TONE_STRONG[shown],
        )}
        data-testid={testId}
      >
        {value}
      </dd>
      {failed ? (
        <dd
          className={cn(
            'inline-flex w-fit items-center gap-1.5 rounded-sm border px-2 py-0.5 text-sm font-semibold',
            TONE_SOFT.danger,
          )}
          data-testid={`${testId}-failed`}
        >
          <Icon {...ICON_PROPS} className="size-4" />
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
  const pending = pendingSignaturesOlderThan(items, now, 3);
  return (
    <WidgetCard
      id="core.qa"
      title={t('title')}
      description={t('description')}
      icon={<ShieldCheck {...ICON_PROPS} />}
    >
      {deadlines.loading && !deadlines.data ? <Loading /> : null}
      {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
      {deadlines.data ? (
        <>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
              value={String(pending)}
              tone={pending > 0 ? 'warning' : 'neutral'}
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
          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">{t('overdueByModule')}</h3>
            {overdue.length === 0 ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Badge tone="success" icon>
                  {t('noOverdue')}
                </Badge>
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2" data-testid="qa-overdue">
                {overdue.map((o) => (
                  <li key={o.module}>
                    <Badge tone="danger" icon>
                      {t('moduleCount', { module: tm(o.module), count: o.count })}
                    </Badge>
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
