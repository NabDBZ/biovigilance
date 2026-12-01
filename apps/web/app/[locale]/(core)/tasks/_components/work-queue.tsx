'use client';

import { MODULE_CODES, TASK_PRIORITIES, type ModuleCode } from '@biovigil/contracts';
import { cn } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, useApi } from '../../documents/_components/common';
import { fieldClass, labelClass } from '../../documents/_components/form';
import { emptyStateOf, sortByDue } from '../_lib/queue';
import { workApi, type TaskView } from '../_lib/work-api';
import { TaskTable } from './task-table';

const TABS = ['mine', 'roles', 'overdue'] as const;
type Tab = (typeof TABS)[number];

async function load(tab: Tab, module: ModuleCode | ''): Promise<TaskView[]> {
  const m = module || undefined;
  if (tab === 'overdue') return (await workApi.overdueTasks(m)).items;
  const page = await workApi.myTasks({
    includeRoleQueues: tab === 'roles',
    ...(m ? { module: m } : {}),
  });
  // « Files de mes rôles » : tâches de file non encore prises par une personne.
  return tab === 'roles' ? page.items.filter((x) => !x.assigneeUserId) : page.items;
}

/** Écran E3 « File de travail » : onglets, filtres (module, priorité), tableau des tâches. */
export function WorkQueue() {
  const t = useTranslations('core.work');
  const { state } = useSession();
  const meId = state.status === 'ready' ? state.me.id : undefined;
  const id = useId();
  const [tab, setTab] = useState<Tab>('mine');
  const [module, setModule] = useState<ModuleCode | ''>('');
  const [priority, setPriority] = useState('');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tasks = useApi(() => load(tab, module), [tab, module]);
  // « Mes tâches » vide : tâches qui attendent dans les files de mes rôles (renvoi, pas de fusion).
  const waiting = useApi(
    async () => (tab === 'mine' ? (await load('roles', module)).length : 0),
    [tab, module],
  );
  const emptyState = emptyStateOf(tab, waiting.data ?? 0);
  const shown = sortByDue((tasks.data ?? []).filter((x) => !priority || x.priority === priority));

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next = (index + delta + TABS.length) % TABS.length;
    setTab(TABS[next] as Tab);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('tasks.title')}</h1>
        <p className="text-muted-foreground">{t('tasks.intro')}</p>
      </div>
      <div
        role="tablist"
        aria-label={t('tasks.tabsLabel')}
        className="flex gap-1 border-b border-border"
      >
        {TABS.map((key, index) => (
          <button
            key={key}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`${id}-panel`}
            tabIndex={tab === key ? 0 : -1}
            onKeyDown={(e) => onTabKey(e, index)}
            onClick={() => setTab(key)}
            className={cn(
              '-mb-px border-b-2 px-4 py-2 text-sm font-medium',
              tab === key
                ? 'border-primary text-primary-strong'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`tasks.tabs.${key}`)}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${tab}`}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap gap-4">
          <div className="flex min-w-48 flex-col gap-1">
            <label htmlFor={`${id}-module`} className={labelClass}>
              {t('tasks.filterModule')}
            </label>
            <select
              id={`${id}-module`}
              className={fieldClass}
              value={module}
              onChange={(e) => setModule(e.target.value as ModuleCode | '')}
            >
              <option value="">{t('common.all')}</option>
              {MODULE_CODES.map((m) => (
                <option key={m} value={m}>
                  {t(`modules.${m}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-w-48 flex-col gap-1">
            <label htmlFor={`${id}-priority`} className={labelClass}>
              {t('tasks.filterPriority')}
            </label>
            <select
              id={`${id}-priority`}
              className={fieldClass}
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="">{t('common.all')}</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t(`priority.${p}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {tasks.loading && !tasks.data ? <Loading /> : null}
        {tasks.error ? <ErrorAlert error={tasks.error} /> : null}
        {tasks.data ? (
          shown.length === 0 ? (
            <p className="rounded-md border border-dashed border-border-strong bg-muted px-4 py-6 text-center">
              {emptyState === 'seeRoleQueues' ? (
                <>
                  {t('tasks.emptyMineRoles', { count: waiting.data ?? 0 })}{' '}
                  <button type="button" className="underline" onClick={() => setTab('roles')}>
                    {t('tasks.openRoleQueues')}
                  </button>
                </>
              ) : (
                t('tasks.empty')
              )}
            </p>
          ) : (
            <TaskTable
              tasks={shown}
              meId={meId}
              caption={t('tasks.caption', { count: shown.length })}
              onChanged={tasks.reload}
            />
          )
        ) : null}
      </div>
    </div>
  );
}
