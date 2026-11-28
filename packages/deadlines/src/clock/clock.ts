/**
 * Horloges injectables (M0 §6.1 « Horloge ») : `SystemClock` en production, `FakeClock` dans
 * les tests.
 *
 * @packageDocumentation
 */
import type { Clock } from '@biovigil/contracts';

export type { Clock };

/** Horloge système. */
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Durée d'avance d'une {@link FakeClock}. */
export interface ClockAdvance {
  days?: number;
  hours?: number;
  minutes?: number;
  seconds?: number;
  ms?: number;
}

function toDate(value: Date | string | number): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new RangeError('FakeClock: instant invalide');
  return d;
}

/** Horloge contrôlée par le test : figée jusqu'à `set` ou `advance`. */
export class FakeClock implements Clock {
  private current: number;

  constructor(start: Date | string | number = '2027-01-01T13:00:00Z') {
    this.current = toDate(start).getTime();
  }

  /** Instant courant (copie : le modifier n'altère pas l'horloge). */
  now(): Date {
    return new Date(this.current);
  }

  /** Fixe l'instant courant. */
  set(value: Date | string | number): this {
    this.current = toDate(value).getTime();
    return this;
  }

  /** Avance l'horloge (millisecondes ou durée composée ; jamais en arrière). */
  advance(by: number | ClockAdvance): this {
    const ms =
      typeof by === 'number'
        ? by
        : (by.days ?? 0) * 86_400_000 +
          (by.hours ?? 0) * 3_600_000 +
          (by.minutes ?? 0) * 60_000 +
          (by.seconds ?? 0) * 1000 +
          (by.ms ?? 0);
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('FakeClock: avance négative');
    this.current += ms;
    return this;
  }
}
