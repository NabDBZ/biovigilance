'use client';

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  computeCountdown,
  DeadlineChip,
  EmptyState,
  ICON_PROPS,
  KpiTile,
  PageHeader,
  buttonClasses,
  cn,
  DISPLAY_TIME_ZONE,
} from '@biovigil/ui';
import {
  AlarmClock,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  FileSignature,
  HeartPulse,
  ListTodo,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '../../../../i18n/navigation';
import { Loading, ErrorAlert, useApi } from '../documents/_components/common';
import { allows, PermissionGate, useSession } from '../_shell/session';
import { workApi, type DeadlineView } from '../tasks/_lib/work-api';
import { useDeadlineText } from './deadline-label';

type Bucket = 'overdue' | 'today' | 'week';

/** Répartit les échéances ouvertes : en retard, aujourd'hui (HE), 7 prochains jours. */
export function bucketDeadlines(items: readonly DeadlineView[], now: Date) {
  const buckets: Record<Bucket, DeadlineView[]> = { overdue: [], today: [], week: [] };
  for (const d of [...items].sort((a, b) => a.dueAt.localeCompare(b.dueAt))) {
    const info = computeCountdown(d.dueAt, now);
    if (info.state === 'overdue') buckets.overdue.push(d);
    else if (info.state === 'due_today') buckets.today.push(d);
    else if (info.days <= 7) buckets.week.push(d);
  }
  return buckets;
}

/** En-tête de l'accueil : salutation personnalisée, question directrice, action principale. */
export function HomeHeader() {
  const t = useTranslations('core.home');
  const locale = useLocale();
  const { state } = useSession();
  const first = state.status === 'ready' ? state.me.displayName.split(/\s+/)[0] : undefined;
  const date = new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: DISPLAY_TIME_ZONE,
  }).format(new Date());
  return (
    <PageHeader
      variant="hero"
      eyebrow={first ? t('greeting', { name: first }) : t('greetingAnonymous')}
      title={t('title')}
      description={`${t('today', { date })} ${t('intro')}`}
      actions={
        <PermissionGate required={['core.task.read']}>
          <Link href="/tasks" className={buttonClasses('primary', 'lg')}>
            <ListTodo {...ICON_PROPS} />
            {t('primaryAction')}
          </Link>
        </PermissionGate>
      }
    />
  );
}

/** Nom en clair du module propriétaire d'une échéance. */
function useModuleName() {
  const t = useTranslations();
  const tp = useTranslations('core.home.priorities');
  return (module: string) =>
    module === 'm0'
      ? tp('platform')
      : (t as unknown as (k: string) => string)(`${module}.nav.main`);
}

const LANES: { id: Bucket; icon: LucideIcon; empty: string; tone: string }[] = [
  { id: 'overdue', icon: AlarmClock, empty: 'emptyOverdue', tone: 'text-danger bg-danger-soft' },
  { id: 'today', icon: CalendarClock, empty: 'emptyToday', tone: 'text-warning bg-warning-soft' },
  { id: 'week', icon: CalendarDays, empty: 'emptyWeek', tone: 'text-info bg-info-soft' },
];

/** Tuiles d'indicateurs et bloc prioritaire « En retard / Aujourd'hui / Cette semaine ». */
export function HomeOverview() {
  const { state } = useSession();
  const granted = state.status === 'ready' ? state.permissions : new Set<string>();
  const canDeadlines = allows(granted, ['core.deadline.read']);
  const canTasks = allows(granted, ['core.task.read']);
  if (!canDeadlines && !canTasks) return null;
  return <Overview canDeadlines={canDeadlines} canTasks={canTasks} />;
}

function Overview({ canDeadlines, canTasks }: { canDeadlines: boolean; canTasks: boolean }) {
  const t = useTranslations('core.home');
  const now = new Date();
  const deadlines = useApi(
    () => (canDeadlines ? workApi.deadlines({ status: ['open'] }) : Promise.resolve(null)),
    [canDeadlines],
  );
  const today = useApi(() => (canTasks ? workApi.today() : Promise.resolve(null)), [canTasks]);
  const describe = useDeadlineText();
  const moduleName = useModuleName();
  const buckets = bucketDeadlines(deadlines.data?.items ?? [], now);
  const count = (n: number | undefined) => (n === undefined ? t('kpi.unknown') : n);
  const ready = Boolean(deadlines.data);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="home-kpi-title">
        <h2 id="home-kpi-title" className="sr-only">
          {t('kpi.label')}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {canDeadlines ? (
            <>
              <KpiTile
                tone={ready && buckets.overdue.length === 0 ? 'success' : 'danger'}
                label={t('kpi.overdue')}
                value={count(ready ? buckets.overdue.length : undefined)}
                hint={t('kpi.overdueHint')}
                href="/deadlines"
                linkAs={Link}
              />
              <KpiTile
                tone={ready && buckets.today.length === 0 ? 'success' : 'warning'}
                icon={<CalendarClock {...ICON_PROPS} />}
                label={t('kpi.today')}
                value={count(ready ? buckets.today.length : undefined)}
                hint={t('kpi.todayHint')}
                href="/deadlines"
                linkAs={Link}
              />
              <KpiTile
                tone="info"
                icon={<CalendarDays {...ICON_PROPS} />}
                label={t('kpi.week')}
                value={count(ready ? buckets.week.length : undefined)}
                hint={t('kpi.weekHint')}
                href="/deadlines"
                linkAs={Link}
              />
            </>
          ) : null}
          {canTasks ? (
            <KpiTile
              icon={<ListTodo {...ICON_PROPS} />}
              label={t('kpi.tasks')}
              value={count(today.data?.page.items.length)}
              hint={t('kpi.tasksHint')}
              href="/tasks"
              linkAs={Link}
            />
          ) : null}
        </div>
      </section>

      {canDeadlines ? (
        <section aria-labelledby="home-priorities-title" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="home-priorities-title"
                className="font-display text-2xl font-semibold text-primary-strong"
              >
                {t('priorities.title')}
              </h2>
              <p className="text-muted-foreground">{t('priorities.description')}</p>
            </div>
            <Link href="/deadlines" className={buttonClasses('secondary', 'sm')}>
              {t('priorities.seeAll')}
              <ArrowRight {...ICON_PROPS} />
            </Link>
          </div>
          {deadlines.loading && !deadlines.data ? <Loading /> : null}
          {deadlines.error ? <ErrorAlert error={deadlines.error} /> : null}
          {ready ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {LANES.map((lane) => {
                const items = buckets[lane.id];
                const Icon = lane.icon;
                return (
                  <Card key={lane.id} aria-labelledby={`lane-${lane.id}`} data-lane={lane.id}>
                    <CardHeader className="items-center">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'inline-flex size-9 items-center justify-center rounded-full',
                            lane.tone,
                          )}
                        >
                          <Icon {...ICON_PROPS} className="size-5" />
                        </span>
                        <CardTitle id={`lane-${lane.id}`} level={3} className="text-lg">
                          {t(`priorities.${lane.id}`)}
                        </CardTitle>
                        <span className="ml-auto rounded-full bg-sunken px-2.5 py-0.5 text-sm font-bold tabular-nums">
                          {items.length}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {items.length === 0 ? (
                        <EmptyState
                          size="compact"
                          headingLevel={4}
                          title={t(`priorities.${lane.empty}` as 'priorities.emptyToday')}
                        />
                      ) : (
                        <ul className="flex flex-col divide-y divide-border">
                          {items.slice(0, 4).map((d) => {
                            const text = describe(d.dueAt, now);
                            return (
                              <li key={d.id} className="flex flex-col gap-1.5 py-3 first:pt-0">
                                <span className="font-semibold">{moduleName(d.entity.module)}</span>
                                <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                                  <DeadlineChip
                                    urgency={text.urgency}
                                    label={text.label}
                                    dateTime={d.dueAt}
                                    srLabel={text.sr}
                                  />
                                  <span aria-hidden="true">
                                    {t('priorities.dueOn', { date: text.date })}
                                  </span>
                                </span>
                              </li>
                            );
                          })}
                          {items.length > 4 ? (
                            <li className="pt-3 text-sm font-semibold text-primary">
                              {t('priorities.more', { count: items.length - 4 })}
                            </li>
                          ) : null}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

const QUICK: { href: string; key: string; icon: LucideIcon; permission: string }[] = [
  { href: '/tasks', key: 'tasks', icon: ListTodo, permission: 'core.task.read' },
  { href: '/pv/cases', key: 'cases', icon: HeartPulse, permission: 'm1.case.read' },
  { href: '/documents', key: 'documents', icon: FileSignature, permission: 'core.document.read' },
  { href: '/search', key: 'search', icon: Search, permission: 'core.search.use:all' },
];

/** Accès rapides par tâche (filtrés par les permissions de la session). */
export function QuickAccess() {
  const t = useTranslations('core.home.quick');
  const { state } = useSession();
  const granted = state.status === 'ready' ? state.permissions : new Set<string>();
  const items = QUICK.filter((q) => allows(granted, [q.permission]));
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="home-quick-title" className="flex flex-col gap-4">
      <div>
        <h2
          id="home-quick-title"
          className="font-display text-2xl font-semibold text-primary-strong"
        >
          {t('title')}
        </h2>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((q) => {
          const Icon = q.icon;
          return (
            <li key={q.href}>
              <Link
                href={q.href}
                className="group flex min-h-20 items-center gap-4 rounded-lg border border-border bg-surface p-4 text-foreground no-underline shadow-card transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-px hover:border-primary/40 hover:shadow-raised"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-12 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors group-hover:bg-primary-hover"
                >
                  <Icon {...ICON_PROPS} className="size-6" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold text-primary-strong">{t(q.key as 'tasks')}</span>
                  <span className="text-sm text-muted-foreground">
                    {t(`${q.key}Hint` as 'tasksHint')}
                  </span>
                </span>
                <ArrowRight
                  {...ICON_PROPS}
                  className="size-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
