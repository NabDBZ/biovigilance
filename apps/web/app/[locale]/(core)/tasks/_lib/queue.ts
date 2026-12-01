/**
 * Logique pure de la file de travail (lot M0-48) : tri par échéance, prochaine action et
 * responsable d'une tâche. Aucune règle réglementaire : l'échéance (`dueAt`) vient de l'API
 * (`@biovigil/deadlines` côté serveur) ; l'écran ne fait que l'ordonner et la présenter.
 */
import type { TaskView } from './work-api';

/** Prochaine action proposée à l'utilisateur courant. */
export type NextAction = 'claim' | 'complete' | 'waitBlocked' | 'waitOther' | 'none';

const ACTIVE = new Set(['open', 'in_progress', 'blocked']);

/** Vrai si la tâche est active (ouverte, en cours ou bloquée). */
export function isActive(task: Pick<TaskView, 'status'>): boolean {
  return ACTIVE.has(task.status);
}

/** Échéance effective : celle de l'échéance réglementaire liée, sinon celle de la tâche. */
export function dueOf(task: Pick<TaskView, 'dueAt' | 'deadline'>): string | undefined {
  return task.deadline?.dueAt ?? task.dueAt;
}

/** Vrai si l'échéance est dépassée à l'instant `now`. */
export function isOverdue(task: Pick<TaskView, 'dueAt' | 'deadline'>, now: Date): boolean {
  const due = dueOf(task);
  return due !== undefined && Date.parse(due) < now.getTime();
}

const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };

/**
 * Tri « À faire aujourd'hui » : échéance croissante (les retards viennent donc en premier), puis
 * priorité décroissante, puis numéro ; sans échéance, à la fin.
 */
export function sortByDue<T extends Pick<TaskView, 'dueAt' | 'deadline' | 'priority' | 'number'>>(
  tasks: readonly T[],
): T[] {
  return [...tasks].sort((a, b) => {
    const da = dueOf(a);
    const db = dueOf(b);
    if (da !== db) {
      if (da === undefined) return 1;
      if (db === undefined) return -1;
      const diff = Date.parse(da) - Date.parse(db);
      if (diff !== 0) return diff;
    }
    const pa = PRIORITY_RANK[a.priority] ?? 9;
    const pb = PRIORITY_RANK[b.priority] ?? 9;
    return pa - pb || a.number.localeCompare(b.number);
  });
}

/** Prochaine action de l'utilisateur `meId` sur la tâche. */
export function nextAction(
  task: Pick<TaskView, 'status' | 'assigneeUserId'>,
  meId: string | undefined,
): NextAction {
  if (task.status === 'blocked') return 'waitBlocked';
  if (task.status === 'open') return 'claim';
  if (task.status === 'in_progress') {
    return !task.assigneeUserId || task.assigneeUserId === meId ? 'complete' : 'waitOther';
  }
  return 'none';
}

/** Responsable affiché : moi, une autre personne, ou une file de rôle. */
export type Responsible =
  | { kind: 'me' }
  | { kind: 'user'; userId: string }
  | { kind: 'role'; role: string }
  | { kind: 'none' };

export function responsibleOf(
  task: Pick<TaskView, 'assigneeUserId' | 'assigneeRole'>,
  meId: string | undefined,
): Responsible {
  if (task.assigneeUserId) {
    return task.assigneeUserId === meId
      ? { kind: 'me' }
      : { kind: 'user', userId: task.assigneeUserId };
  }
  if (task.assigneeRole) return { kind: 'role', role: task.assigneeRole };
  return { kind: 'none' };
}

/** Clé i18n du titre d'un type de tâche (`core.signature.step` → `signature_step`). */
export function taskTypeKey(type: string): string {
  return type.replace(/^core\./, '').replace(/[^a-z0-9]+/g, '_');
}

/**
 * État vide d'une vue de la file. « Mes tâches » ne liste que les tâches attribuées à la personne
 * (une tâche de file de rôle se « prend » d'abord : attribution nominative, traçable) ; si la vue
 * est vide alors que des tâches attendent dans les files de ses rôles, l'écran le dit et renvoie
 * vers « Files de mes rôles » au lieu d'un simple « Aucune tâche ».
 */
export function emptyStateOf(
  tab: 'mine' | 'roles' | 'overdue',
  roleQueueCount: number,
): 'empty' | 'seeRoleQueues' {
  return tab === 'mine' && roleQueueCount > 0 ? 'seeRoleQueues' : 'empty';
}
