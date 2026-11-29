// M3-05 : planificateur quotidien de M3 (REQ-M3-001, REQ-M3-020) — ordonnancement seulement.
import { describe, expect, it } from 'vitest';
import {
  InlineM3Scheduler,
  M3_DAILY_CRON,
  torontoDate,
  type M3DailyProcessor,
} from '../src/m3/scheduler.js';

describe('M3-05 planificateur quotidien (travailleur)', () => {
  it('@REQ-M3-001 une passe par jour HE, à partir de 02 h HE', async () => {
    let now = new Date('2027-01-15T06:00:00Z'); // 01 h HE
    const days: string[] = [];
    const processor: M3DailyProcessor = {
      daily: async (runDate) => {
        days.push(runDate);
        return { runDate, activated: 0, runs: 1, retried: 0, qcSampled: false };
      },
    };
    const s = new InlineM3Scheduler(processor, { now: () => now });
    expect(await s.tick()).toBeUndefined();
    now = new Date('2027-01-15T07:00:00Z'); // 02 h HE
    expect(await s.tick()).toMatchObject({ runDate: '2027-01-15' });
    expect(await s.tick()).toBeUndefined();
    now = new Date('2027-01-16T07:30:00Z');
    await s.tick();
    expect(days).toEqual(['2027-01-15', '2027-01-16']);
    expect(M3_DAILY_CRON).toBe('0 2 * * *');
    expect(torontoDate(new Date('2027-01-16T03:00:00Z'))).toBe('2027-01-15');
  });
});
