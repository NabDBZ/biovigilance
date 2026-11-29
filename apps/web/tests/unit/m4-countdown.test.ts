// M4-20 : compte à rebours des échéances (à la minute pour 24 h et 72 h ; ton de l'échéance).
import { describe, expect, it } from 'vitest';
import { countdown } from '../../app/[locale]/(supply)/m4/_lib/countdown';

const now = new Date('2027-03-10T20:05:00Z');

describe('compte à rebours M4', () => {
  it('règle en heures : heures et minutes restantes', () => {
    expect(countdown('2027-03-11T19:05:00Z', now, true)).toMatchObject({
      key: 'hoursMinutes',
      hours: 23,
      minutes: 0,
      tone: 'warning',
    });
    expect(countdown('2027-03-13T19:05:00Z', now, true, 72 * 3600_000)).toMatchObject({
      hours: 71,
      tone: 'ok',
    });
    expect(countdown('2027-03-10T22:04:00Z', now, true, 24 * 3600_000).tone).toBe('danger');
  });

  it('dépassement et règle en jours', () => {
    expect(countdown('2027-03-10T19:35:00Z', now, true)).toMatchObject({
      key: 'overdueHoursMinutes',
      hours: 0,
      minutes: 30,
      tone: 'danger',
    });
    expect(countdown('2027-03-15T20:05:00Z', now, false)).toMatchObject({ key: 'days', days: 5 });
    expect(countdown('2027-03-08T20:05:00Z', now, false).key).toBe('overdueDays');
  });
});
