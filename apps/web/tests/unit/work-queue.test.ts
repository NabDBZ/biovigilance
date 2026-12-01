import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  dueOf,
  emptyStateOf,
  isActive,
  isOverdue,
  nextAction,
  responsibleOf,
  sortByDue,
  taskTypeKey,
} from '../../app/[locale]/(core)/tasks/_lib/queue';

// Lot M0-48 : tri de la file « À faire aujourd'hui », prochaine action, responsable.
const ME = '0190a000-0000-7000-8000-00000000f001' as UUID;
const OTHER = '0190a000-0000-7000-8000-00000000f002' as UUID;

const task = (
  number: string,
  dueAt: string | undefined,
  priority = 'normal',
  extra: { deadline?: { id: UUID; dueAt: string; status: string } } = {},
) => ({ number, priority, ...(dueAt ? { dueAt } : {}), ...extra });

describe('file de travail', () => {
  it('trie par échéance (retards d’abord), puis priorité et numéro ; sans échéance à la fin', () => {
    const sorted = sortByDue([
      task('T-4', undefined),
      task('T-3', '2026-11-30T04:59:59.000Z', 'low'),
      task('T-2', '2026-11-30T04:59:59.000Z', 'critical'),
      task('T-1', '2026-11-28T12:00:00.000Z'),
    ]);
    expect(sorted.map((t) => t.number)).toEqual(['T-1', 'T-2', 'T-3', 'T-4']);
  });

  it('l’échéance réglementaire liée prime sur celle de la tâche', () => {
    const t = task('T-1', '2026-12-10T00:00:00.000Z', 'normal', {
      deadline: { id: OTHER, dueAt: '2026-12-01T04:59:59.000Z', status: 'open' },
    });
    expect(dueOf(t)).toBe('2026-12-01T04:59:59.000Z');
    expect(isOverdue(t, new Date('2026-12-02T00:00:00Z'))).toBe(true);
    expect(isOverdue(t, new Date('2026-11-30T00:00:00Z'))).toBe(false);
  });

  it('prochaine action selon l’état et l’attribution', () => {
    expect(nextAction({ status: 'open' }, ME)).toBe('claim');
    expect(nextAction({ status: 'in_progress', assigneeUserId: ME }, ME)).toBe('complete');
    expect(nextAction({ status: 'in_progress', assigneeUserId: OTHER }, ME)).toBe('waitOther');
    expect(nextAction({ status: 'blocked', assigneeUserId: ME }, ME)).toBe('waitBlocked');
    expect(nextAction({ status: 'done' }, ME)).toBe('none');
    expect(isActive({ status: 'blocked' })).toBe(true);
    expect(isActive({ status: 'cancelled' })).toBe(false);
  });

  it('responsable : moi, autre personne, file de rôle ou personne', () => {
    expect(responsibleOf({ assigneeUserId: ME }, ME)).toEqual({ kind: 'me' });
    expect(responsibleOf({ assigneeUserId: OTHER }, ME)).toEqual({ kind: 'user', userId: OTHER });
    expect(responsibleOf({ assigneeRole: 'qa' }, ME)).toEqual({ kind: 'role', role: 'qa' });
    expect(responsibleOf({}, ME)).toEqual({ kind: 'none' });
    expect(taskTypeKey('core.signature.step')).toBe('signature_step');
  });
});

describe('« Mes tâches » vide et files de rôles', () => {
  it('renvoie vers « Files de mes rôles » quand des tâches de rôle attendent', () => {
    expect(emptyStateOf('mine', 1)).toBe('seeRoleQueues');
    expect(emptyStateOf('mine', 0)).toBe('empty');
    expect(emptyStateOf('roles', 3)).toBe('empty');
    expect(emptyStateOf('overdue', 3)).toBe('empty');
  });
});
