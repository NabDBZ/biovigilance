// Tâches de fond de M2 (`POST /jobs/:job/run`) : compte de service seulement, tâche inconnue
// refusée, planificateur des RSA exécuté (`AsrScheduler.tick`).
import { isBiovigilError } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { createM2TestBed } from '../test-support/setup.js';

describe('M2 — tâches de fond', () => {
  it('refuse un utilisateur et une tâche inconnue', async () => {
    const t = createM2TestBed();
    const user = await t.jobs.run(t.as('pv_head'), { job: 'asr_tick' }).catch((e: unknown) => e);
    expect(isBiovigilError(user) && user.code).toBe('FORBIDDEN');
    const bad = await t.jobs.run(t.system(), { job: 'nope' }).catch((e: unknown) => e);
    expect(isBiovigilError(bad) && bad.code).toBe('VALIDATION');
  });

  it('asr_tick : AsrScheduler.tick sous le contexte système', async () => {
    const t = createM2TestBed();
    const r = await t.jobs.run(t.system(), { job: 'asr_tick' });
    expect(r).toMatchObject({ job: 'asr_tick', counts: { created: 0, locked: 0 } });
  });
});
