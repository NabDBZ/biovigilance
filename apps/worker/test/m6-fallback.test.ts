// M6-20 — tâche de repli du travailleur : appelle le port, signale les erreurs sans s'arrêter.
import { describe, expect, it, vi } from 'vitest';
import { fallbackJob } from '../src/m6/fallback/index.js';
import { M6JobScheduler } from '../src/m6/scheduler.js';

describe('M6-20 — tâche de repli', () => {
  it('REQ-M6-011 : exécute la passe et signale une erreur sans propager', async () => {
    const check = vi.fn().mockResolvedValueOnce(['s1']).mockRejectedValueOnce(new Error('x'));
    const onError = vi.fn();
    const s = new M6JobScheduler([fallbackJob({ checkThreatened: check })], { onError });
    expect(await s.runOnce('m6-fallback-check')).toBe(true);
    expect(await s.runOnce('m6-fallback-check')).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(await s.runOnce('inconnue')).toBe(false);
  });

  it('démarre une minuterie par tâche et la libère', () => {
    const set = vi.fn().mockReturnValue(1);
    const clear = vi.fn();
    const s = new M6JobScheduler([fallbackJob({ checkThreatened: async () => [] }, 1000)], {
      setIntervalFn: set,
      clearIntervalFn: clear,
    });
    s.start();
    expect(set).toHaveBeenCalledWith(expect.any(Function), 1000);
    s.close();
    expect(clear).toHaveBeenCalledWith(1);
  });
});
