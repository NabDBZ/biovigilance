import { AlarmClock, CalendarCheck, CalendarClock, Hourglass } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_SOFT } from '../lib/tones.js';
import type { BadgeTone } from './badge.js';
import { deadlineUrgency } from './deadline-chip.js';

/** Fuseau d'affichage de BioVigil (CLAUDE.md §2 « Horodatage »). */
export const DISPLAY_TIME_ZONE = 'America/Toronto';

export type CountdownState = 'upcoming' | 'due_today' | 'overdue';

export interface CountdownInfo {
  state: CountdownState;
  /** Jours civils (HE) restants si `upcoming`, de retard si `overdue`, 0 si `due_today`. */
  days: number;
  /** Échéance en ISO 8601 (UTC). */
  dueAtIso: string;
}

function calendarDayNumber(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Math.round(Date.UTC(get('year'), get('month') - 1, get('day')) / 86_400_000);
}

/**
 * Compte à rebours d'AFFICHAGE en jours civils de l'heure de l'Est.
 * L'échéance elle-même (`dueAt`) est toujours calculée par `@biovigil/deadlines` ;
 * ce composant ne fait que la présenter (« J-n », « J0 », « en retard »).
 * Une échéance dépassée, même le jour même, est « en retard » (valeur prudente).
 */
export function computeCountdown(
  dueAt: Date | string,
  now: Date = new Date(),
  timeZone: string = DISPLAY_TIME_ZONE,
): CountdownInfo {
  const due = typeof dueAt === 'string' ? new Date(dueAt) : dueAt;
  if (Number.isNaN(due.getTime())) throw new RangeError('Échéance invalide');
  const diff = calendarDayNumber(due, timeZone) - calendarDayNumber(now, timeZone);
  const dueAtIso = due.toISOString();
  if (due.getTime() < now.getTime()) {
    return { state: 'overdue', days: Math.max(0, -diff), dueAtIso };
  }
  if (diff === 0) return { state: 'due_today', days: 0, dueAtIso };
  return { state: 'upcoming', days: diff, dueAtIso };
}

/** Ton selon l'urgence : en retard ou J0 = danger ; J-1 à J-2 = avertissement ; J-3 à J-5 = info. */
export function countdownTone(info: CountdownInfo): BadgeTone {
  if (info.state !== 'upcoming') return 'danger';
  if (info.days <= 2) return 'warning';
  if (info.days <= 5) return 'info';
  return 'neutral';
}

export interface CountdownLabels {
  /** Libellé visible court (ex. « J-5 », « En retard »). */
  short: string;
  /** Phrase complète annoncée aux lecteurs d'écran (ex. « 5 jours restants avant l'échéance du … »). */
  full: string;
}

export interface CountdownProps {
  dueAt: Date | string;
  /** Instant de référence ; à fournir côté serveur pour un rendu stable. */
  now?: Date;
  timeZone?: string;
  /** Fournit les libellés traduits (le paquet UI ne contient aucun texte). */
  labels: (info: CountdownInfo) => CountdownLabels;
  className?: string;
}

const ICONS = {
  overdue: AlarmClock,
  today: AlarmClock,
  soon: Hourglass,
  upcoming: CalendarClock,
  later: CalendarCheck,
};

/**
 * Puce d'échéance accessible (style `DeadlineChip`) : icône, texte court visible, phrase
 * complète pour les lecteurs d'écran.
 */
export function Countdown({ dueAt, now, timeZone, labels, className }: CountdownProps) {
  const info = computeCountdown(dueAt, now, timeZone);
  const { short, full } = labels(info);
  const urgency = deadlineUrgency(info.state, info.days);
  const Icon = ICONS[urgency];
  return (
    <span
      data-state={info.state}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-sm font-semibold leading-5 tabular-nums whitespace-nowrap',
        TONE_SOFT[countdownTone(info)],
        info.state === 'overdue' && 'border-danger bg-danger text-danger-foreground',
        className,
      )}
    >
      <Icon {...ICON_PROPS} className="size-4 shrink-0" />
      <time dateTime={info.dueAtIso}>
        <span aria-hidden="true">{short}</span>
        <span className="sr-only">{full}</span>
      </time>
    </span>
  );
}
