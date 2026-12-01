'use client';

import {
  Badge,
  Button,
  Dialog,
  FormField,
  type BadgeTone,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { DeadlineCountdown, ErrorAlert, useDateTime } from '../../documents/_components/common';
import { fieldClass } from '../../documents/_components/form';
import { isRole } from '../../_shell/roles';
import { dueOf, nextAction, responsibleOf, taskTypeKey } from '../_lib/queue';
import { workApi, type TaskView } from '../_lib/work-api';

/** Titre traduit d'une tâche (type connu), sinon le titre fourni par l'API. */
export function useTaskTitle(): (task: TaskView) => string {
  const t = useTranslations('core.work.taskTypes');
  return (task) => {
    const key = taskTypeKey(task.type);
    return t.has(key as never) ? t(key as never) : task.title;
  };
}

/** Ton des pastilles d'état et de priorité (la couleur ne fait que renforcer le libellé). */
const STATUS_TONE: Record<string, BadgeTone> = {
  open: 'info',
  in_progress: 'info',
  blocked: 'warning',
  done: 'success',
  cancelled: 'neutral',
};
const PRIORITY_TONE: Record<string, BadgeTone> = {
  low: 'neutral',
  normal: 'neutral',
  high: 'warning',
  critical: 'danger',
};

/** Libellé du responsable d'une tâche. */
export function ResponsibleLabel({ task, meId }: { task: TaskView; meId: string | undefined }) {
  const t = useTranslations('core.work.common');
  const tRoles = useTranslations('core.roles');
  const r = responsibleOf(task, meId);
  if (r.kind === 'me') return <>{t('me')}</>;
  if (r.kind === 'user') return <>{t('otherUser')}</>;
  if (r.kind === 'role') {
    return <>{t('role', { role: isRole(r.role) ? tRoles(r.role) : r.role })}</>;
  }
  return <>{t('unassigned')}</>;
}

export interface TaskTableProps {
  tasks: readonly TaskView[];
  meId: string | undefined;
  caption: string;
  /** Appelé après une action réussie (recharger la liste). */
  onChanged: () => void;
  /** Colonnes réduites (widget d'accueil). */
  compact?: boolean;
}

/**
 * Tableau des tâches : échéance (compte à rebours J-n, date HE), tâche, responsable, état et
 * prochaine action (« Prendre », « Terminer »). Les actions passent par l'API (auditées).
 */
export function TaskTable({ tasks, meId, caption, onChanged, compact = false }: TaskTableProps) {
  const t = useTranslations('core.work');
  const format = useDateTime();
  const title = useTaskTitle();
  const outcomeId = useId();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [completing, setCompleting] = useState<TaskView>();
  const [outcome, setOutcome] = useState('');

  const run = async (task: TaskView, action: 'claim' | 'complete', body = {}) => {
    setBusy(task.id);
    setError(undefined);
    try {
      await workApi.taskAction(task.id, action, body);
      setNotice(
        t(action === 'claim' ? 'actions.claimed' : 'actions.completed', { number: task.number }),
      );
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p
        role="status"
        className="rounded-md border border-success/30 bg-success-soft px-4 py-2 font-semibold text-success empty:hidden"
      >
        {notice}
      </p>
      {error ? <ErrorAlert error={error} /> : null}
      <Table>
        <TableCaption>{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('common.due')}</TableHead>
            <TableHead scope="col">{t('common.task')}</TableHead>
            {compact ? null : <TableHead scope="col">{t('common.module')}</TableHead>}
            <TableHead scope="col">{t('common.responsible')}</TableHead>
            <TableHead scope="col">{t('common.status')}</TableHead>
            {compact ? null : <TableHead scope="col">{t('common.priority')}</TableHead>}
            <TableHead scope="col">{t('common.nextAction')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tasks.map((task) => {
            const due = dueOf(task);
            const action = nextAction(task, meId);
            return (
              <TableRow key={task.id} data-testid="task-row" data-task-number={task.number}>
                <TableCell>
                  {due ? (
                    <div className="flex flex-col gap-1">
                      <DeadlineCountdown dueAt={due} />
                      <span className="text-sm text-muted-foreground">{format(due)}</span>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">{t('common.noDue')}</span>
                  )}
                </TableCell>
                <TableCell>
                  <span className="font-semibold">{title(task)}</span>
                  <span className="block font-mono text-sm text-muted-foreground">
                    {task.number}
                  </span>
                </TableCell>
                {compact ? null : <TableCell>{t(`modules.${task.module}`)}</TableCell>}
                <TableCell>
                  <ResponsibleLabel task={task} meId={meId} />
                </TableCell>
                <TableCell>
                  <Badge tone={STATUS_TONE[task.status] ?? 'neutral'} icon>
                    {t(`taskStatus.${task.status}`)}
                  </Badge>
                </TableCell>
                {compact ? null : (
                  <TableCell>
                    <Badge tone={PRIORITY_TONE[task.priority] ?? 'neutral'}>
                      {t.has(`priority.${task.priority}` as never)
                        ? t(`priority.${task.priority}` as never)
                        : task.priority}
                    </Badge>
                  </TableCell>
                )}
                <TableCell>
                  {action === 'claim' ? (
                    <Button
                      size="sm"
                      disabled={busy === task.id}
                      aria-label={t('actions.claimLabel', { number: task.number })}
                      onClick={() => void run(task, 'claim')}
                    >
                      {t('actions.claim')}
                    </Button>
                  ) : action === 'complete' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy === task.id}
                      aria-label={t('actions.completeLabel', { number: task.number })}
                      onClick={() => {
                        setOutcome('');
                        setCompleting(task);
                      }}
                    >
                      {t('actions.complete')}
                    </Button>
                  ) : (
                    <span className="text-sm text-muted-foreground">{t(`actions.${action}`)}</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <Dialog
        open={completing !== undefined}
        onClose={() => setCompleting(undefined)}
        title={t('actions.completeTitle', { number: completing?.number ?? '' })}
        description={t('actions.completeDescription')}
        closeLabel={t('common.close')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCompleting(undefined)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => {
                const task = completing;
                setCompleting(undefined);
                if (task)
                  void run(task, 'complete', outcome.trim() ? { outcome: outcome.trim() } : {});
              }}
            >
              {t('actions.confirm')}
            </Button>
          </div>
        }
      >
        <FormField id={outcomeId} label={t('actions.outcome')}>
          <input
            id={outcomeId}
            className={fieldClass}
            maxLength={200}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          />
        </FormField>
      </Dialog>
    </div>
  );
}
