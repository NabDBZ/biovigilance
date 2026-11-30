// M6-21 — tâche quotidienne de rapprochement : rien avant 06 h HE, une passe ensuite.
import { describe, expect, it, vi } from 'vitest';
import { reconcileJob, torontoHour } from '../src/m6/reconcile/index.js';

describe('M6-21 — tâche de rapprochement', () => {
  it('REQ-M6-008 : n’agit pas avant 06 h HE', async () => {
    const run = vi.fn().mockResolvedValue({ id: 'r', anomalies: [] });
    const early = reconcileJob({ run }, () => new Date('2026-12-05T10:30:00Z')); // 05 h 30 HE
    expect(await early.run()).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    const ok = reconcileJob({ run }, () => new Date('2026-12-05T11:00:00Z')); // 06 h HE
    await ok.run();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('heure de l’Est (heure d’été comprise)', () => {
    expect(torontoHour(new Date('2026-07-05T10:00:00Z'))).toBe(6);
    expect(torontoHour(new Date('2026-12-05T05:00:00Z'))).toBe(0);
  });
});
