'use client';

import { computeCountdown, deadlineUrgency, type DeadlineUrgency } from '@biovigil/ui';
import { useTranslations } from 'next-intl';
import { useDateTime } from '../documents/_components/common';

export interface DeadlineText {
  urgency: DeadlineUrgency;
  /** Libellé en clair (« Dans 3 jours », « En retard de 2 jours »). */
  label: string;
  /** Date et heure HE. */
  date: string;
  /** Phrase complète pour les lecteurs d'écran. */
  sr: string;
}

/**
 * Échéance exprimée en clair, en jours civils de l'heure de l'Est (affichage seulement : l'échéance
 * elle-même vient de `@biovigil/deadlines`).
 */
export function useDeadlineText(): (dueAt: string, now?: Date) => DeadlineText {
  const t = useTranslations('core.deadline');
  const format = useDateTime();
  return (dueAt, now = new Date()) => {
    const info = computeCountdown(dueAt, now);
    const urgency = deadlineUrgency(info.state, info.days);
    const label =
      info.state === 'overdue'
        ? info.days === 0
          ? t('overdueToday')
          : t('overdue', { days: info.days })
        : info.state === 'due_today'
          ? t('today')
          : info.days === 1
            ? t('tomorrow')
            : t('inDays', { days: info.days });
    const date = format(dueAt);
    return { urgency, label, date, sr: t('sr', { label, date }) };
  };
}
