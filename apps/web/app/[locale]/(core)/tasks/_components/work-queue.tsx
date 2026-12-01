'use client';

import { MODULE_CODES, TASK_PRIORITIES, type ModuleCode } from '@biovigil/contracts';
import {
  Button,
  controlClasses,
  EmptyState,
  FilterBar,
  FormField,
  ICON_PROPS,
  PageHeader,
  TabPanel,
  Tabs,
} from '@biovigil/ui';
import { AlarmClock, RotateCcw, UserRound, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useSession } from '../../_shell/session';
import { ErrorAlert, Loading, useApi } from '../../documents/_components/common';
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
  const tasks = useApi(() => load(tab, module), [tab, module]);
  // « Mes tâches » vide : tâches qui attendent dans les files de mes rôles (renvoi, pas de fusion).
  const waiting = useApi(
    async () => (tab === 'mine' ? (await load('roles', module)).length : 0),
    [tab, module],
  );
  const emptyState = emptyStateOf(tab, waiting.data ?? 0);
  const shown = sortByDue((tasks.data ?? []).filter((x) => !priority || x.priority === priority));
  const filtered = module !== '' || priority !== '';
  const icons = { mine: UserRound, roles: UsersRound, overdue: AlarmClock } as const;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader title={t('tasks.title')} description={t('tasks.intro')} />
      <div>
        <Tabs
          label={t('tasks.tabsLabel')}
          idBase={`${id}-tasks`}
          value={tab}
          onValueChange={setTab}
          items={TABS.map((key) => {
            const Icon = icons[key];
            return { id: key, label: t(`tasks.tabs.${key}`), icon: <Icon {...ICON_PROPS} /> };
          })}
        />
        <TabPanel idBase={`${id}-tasks`} value={tab} className="flex flex-col gap-4">
          <p className="text-muted-foreground">{t(`tasks.tabHints.${tab}`)}</p>
          <FilterBar
            label={t('tasks.filtersLabel')}
            summary={tasks.data ? t('tasks.caption', { count: shown.length }) : undefined}
            actions={
              filtered ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setModule('');
                    setPriority('');
                  }}
                >
                  <RotateCcw {...ICON_PROPS} />
                  {t('tasks.resetFilters')}
                </Button>
              ) : undefined
            }
          >
            <FormField id={`${id}-module`} label={t('tasks.filterModule')}>
              <select
                id={`${id}-module`}
                className={controlClasses}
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
            </FormField>
            <FormField id={`${id}-priority`} label={t('tasks.filterPriority')}>
              <select
                id={`${id}-priority`}
                className={controlClasses}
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
            </FormField>
          </FilterBar>
          {tasks.loading && !tasks.data ? <Loading /> : null}
          {tasks.error ? <ErrorAlert error={tasks.error} /> : null}
          {tasks.data ? (
            shown.length === 0 ? (
              <EmptyState
                illustration={filtered ? 'search' : 'done'}
                title={filtered ? t('tasks.emptyFiltered') : t('tasks.empty')}
                description={
                  filtered
                    ? t('tasks.emptyFilteredHint')
                    : emptyState === 'seeRoleQueues'
                      ? t('tasks.emptyMineRoles', { count: waiting.data ?? 0 })
                      : t(`tasks.emptyHints.${tab}`)
                }
                action={
                  !filtered && emptyState === 'seeRoleQueues' ? (
                    <Button variant="secondary" onClick={() => setTab('roles')}>
                      <UsersRound {...ICON_PROPS} />
                      {t('tasks.openRoleQueues')}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <TaskTable
                tasks={shown}
                meId={meId}
                caption={t('tasks.caption', { count: shown.length })}
                onChanged={tasks.reload}
              />
            )
          ) : null}
        </TabPanel>
      </div>
    </div>
  );
}
