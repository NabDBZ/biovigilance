/**
 * Horloge factice des simulacres : toutes les dates des simulacres viennent d'elle (UTC).
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant } from '@biovigil/contracts';

/** Durée exprimée en unités usuelles. */
export interface DurationParts {
  days?: number;
  hours?: number;
  minutes?: number;
  seconds?: number;
  milliseconds?: number;
}

/** Instant de départ par défaut (UTC) : 2026-11-28 09:00 HE. */
export const DEFAULT_CLOCK_START: IsoInstant = '2026-11-28T14:00:00.000Z';

/** Fuseau d'affichage de BioVigil. */
export const DISPLAY_TIME_ZONE = 'America/Toronto';

const torontoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: DISPLAY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Date locale `YYYY-MM-DD` (America/Toronto) d'un instant. */
export function torontoDateOf(instant: Date): IsoDate {
  return torontoDate.format(instant);
}

function toMs(d: number | DurationParts): number {
  if (typeof d === 'number') return d;
  return (
    (d.days ?? 0) * 86_400_000 +
    (d.hours ?? 0) * 3_600_000 +
    (d.minutes ?? 0) * 60_000 +
    (d.seconds ?? 0) * 1000 +
    (d.milliseconds ?? 0)
  );
}

/** Horloge contrôlable par les tests. */
export class FakeClock {
  private ms: number;

  constructor(start: IsoInstant | Date = DEFAULT_CLOCK_START) {
    this.ms = (typeof start === 'string' ? new Date(start) : start).getTime();
    if (Number.isNaN(this.ms)) throw new RangeError('FakeClock : instant de départ invalide');
  }

  /** Instant courant. */
  now(): Date {
    return new Date(this.ms);
  }

  /** Instant courant en ISO 8601 UTC (`…Z`). */
  nowIso(): IsoInstant {
    return this.now().toISOString();
  }

  /** Date du jour en heure de l'Est (`YYYY-MM-DD`). */
  today(): IsoDate {
    return torontoDateOf(this.now());
  }

  /** Avance l'horloge (millisecondes ou durée). Refuse de reculer. */
  advance(by: number | DurationParts): IsoInstant {
    const delta = toMs(by);
    if (delta < 0) throw new RangeError('FakeClock : une horloge ne recule pas');
    this.ms += delta;
    return this.nowIso();
  }

  /** Fixe l'instant courant (peut reculer : réservé à la mise en place d'un test). */
  set(instant: IsoInstant | Date): void {
    this.ms = (typeof instant === 'string' ? new Date(instant) : instant).getTime();
  }
}
