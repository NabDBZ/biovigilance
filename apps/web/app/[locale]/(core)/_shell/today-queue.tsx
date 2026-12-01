'use client';

import {
  buttonClasses,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ICON_PROPS,
} from '@biovigil/ui';
import { ArrowRight, ListTodo } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { ErrorAlert, Loading, useApi } from '../documents/_components/common';
import { TaskTable } from '../tasks/_components/task-table';
import { sortByDue } from '../tasks/_lib/queue';
import { workApi } from '../tasks/_lib/work-api';
import { useSession } from './session';
import type { WidgetProps } from './widget-registry';

/**
 * File « À faire aujourd'hui » (écran E2, lot M0-48) : tâches de ma file et de mes rôles échues
 * au plus tard ce soir (HE), retards compris (`GET /tasks/today`), triées par échéance, avec
 * compte à rebours, responsable et prochaine action.
 */
export function TodayQueue(_props: WidgetProps) {
  const t = useTranslations('core.widgets.today');
  const tw = useTranslations('core.work');
  // Lien simple (pas `i18n/navigation`) : la file est aussi chargée par les tests unitaires du registre.
  const locale = useLocale();
  const { state } = useSession();
  const meId = state.status === 'ready' ? state.me.id : undefined;
  const today = useApi(() => workApi.today(), []);
  const tasks = sortByDue(today.data?.page.items ?? []);

  return (
    <Card aria-labelledby="widget-core-today-title" data-widget="core.today">
      <CardHeader
        icon={<ListTodo {...ICON_PROPS} />}
        actions={
          <a href={`/${locale}/tasks`} className={buttonClasses('ghost', 'sm')}>
            {tw('today.seeAll')}
            <ArrowRight {...ICON_PROPS} />
          </a>
        }
      >
        <CardTitle id="widget-core-today-title">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {today.loading && !today.data ? <Loading /> : null}
        {today.error ? <ErrorAlert error={today.error} /> : null}
        {today.data ? (
          tasks.length === 0 ? (
            <EmptyState
              size="compact"
              illustration="done"
              title={t('empty')}
              description={t('emptyHint')}
            />
          ) : (
            <>
              <p
                className={
                  today.data.overdueCount > 0
                    ? 'font-semibold text-danger'
                    : 'text-muted-foreground'
                }
                data-testid="today-overdue-count"
              >
                {tw('today.overdueCount', { count: today.data.overdueCount })}
              </p>
              <TaskTable
                tasks={tasks}
                meId={meId}
                compact
                caption={tw('today.caption', { date: today.data.date })}
                onChanged={today.reload}
              />
            </>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
