import { AlarmClock, CalendarCheck, CalendarClock, Hourglass, type LucideIcon } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { ICON_PROPS, TONE_SOFT, type Tone } from '../lib/tones.js';

/** Urgence d'une échéance, exprimée pour l'humain. */
export type DeadlineUrgency = 'overdue' | 'today' | 'soon' | 'upcoming' | 'later' | 'none';

const URGENCY_TONE: Record<DeadlineUrgency, Tone> = {
  overdue: 'danger',
  today: 'danger',
  soon: 'warning',
  upcoming: 'info',
  later: 'neutral',
  none: 'neutral',
};

const URGENCY_ICON: Record<DeadlineUrgency, LucideIcon> = {
  overdue: AlarmClock,
  today: AlarmClock,
  soon: Hourglass,
  upcoming: CalendarClock,
  later: CalendarCheck,
  none: CalendarCheck,
};

/** Urgence selon les jours civils restants (en retard ou J0 = danger ; J-1/J-2 = attention…). */
export function deadlineUrgency(state: 'upcoming' | 'due_today' | 'overdue', days: number) {
  if (state === 'overdue') return 'overdue' as const;
  if (state === 'due_today') return 'today' as const;
  if (days <= 2) return 'soon' as const;
  if (days <= 5) return 'upcoming' as const;
  return 'later' as const;
}

export function deadlineTone(urgency: DeadlineUrgency): Tone {
  return URGENCY_TONE[urgency];
}

export interface DeadlineChipProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  urgency: DeadlineUrgency;
  /** Libellé en clair visible (« Dans 3 jours », « En retard de 2 jours »). */
  label: ReactNode;
  /** Précision visible facultative (date et heure HE). */
  detail?: ReactNode;
  /** Instant ISO de l'échéance (élément `<time>`). */
  dateTime?: string;
  /** Phrase complète pour les lecteurs d'écran ; remplace alors `label` + `detail`. */
  srLabel?: string;
}

/**
 * Puce d'échéance : icône + libellé en clair + couleur (jamais la couleur seule, WCAG 1.4.1).
 * Les échéances sont calculées par `@biovigil/deadlines` ; la puce ne fait que les présenter.
 */
export function DeadlineChip({
  urgency,
  label,
  detail,
  dateTime,
  srLabel,
  className,
  ...props
}: DeadlineChipProps) {
  const Icon = URGENCY_ICON[urgency];
  const content = (
    <>
      <span aria-hidden={srLabel ? true : undefined}>{label}</span>
      {detail ? (
        <span
          aria-hidden={srLabel ? true : undefined}
          className="font-normal opacity-90 before:mx-1.5 before:content-['·']"
        >
          {detail}
        </span>
      ) : null}
      {srLabel ? <span className="sr-only">{srLabel}</span> : null}
    </>
  );
  return (
    <span
      data-urgency={urgency}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-sm font-semibold leading-5 tabular-nums whitespace-nowrap',
        TONE_SOFT[URGENCY_TONE[urgency]],
        urgency === 'overdue' && 'border-danger bg-danger text-danger-foreground',
        className,
      )}
      {...props}
    >
      <Icon {...ICON_PROPS} className="size-4 shrink-0" />
      {dateTime ? <time dateTime={dateTime}>{content}</time> : content}
    </span>
  );
}
