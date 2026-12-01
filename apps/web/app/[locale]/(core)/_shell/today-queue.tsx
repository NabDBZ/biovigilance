'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@biovigil/ui';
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
  const locale = useLocale();
  const { state } = useSession();
  const meId = state.status === 'ready' ? state.me.id : undefined;
  const today = useApi(() => workApi.today(), []);
  const tasks = sortByDue(today.data?.page.items ?? []);

  return (
    <Card aria-labelledby="widget-core-today-title" data-widget="core.today">
      <CardHeader>
        <CardTitle id="widget-core-today-title">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {today.loading && !today.data ? <Loading /> : null}
        {today.error ? <ErrorAlert error={today.error} /> : null}
        {today.data ? (
          tasks.length === 0 ? (
            <div className="rounded-md border border-dashed border-border-strong bg-muted px-4 py-6 text-center">
              <p className="font-medium">{t('empty')}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t('emptyHint')}</p>
            </div>
          ) : (
            <>
              <p className="text-sm font-medium" data-testid="today-overdue-count">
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
        <a href={`/${locale}/tasks`} className="text-sm font-medium text-primary-strong underline">
          {tw('today.seeAll')}
        </a>
      </CardContent>
    </Card>
  );
}
