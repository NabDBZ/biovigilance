import { describe, expect, it } from 'vitest';
import { InlineM7Jobs } from '../src/m7/jobs.js';
import { m7ReviewsJob } from '../src/m7/reviews/index.js';

describe('REQ-M7-026 REQ-M7-027 tâches planifiées de M7', () => {
  it('le travail quotidien des revues appelle les processeurs et rend un bilan', async () => {
    const calls: string[] = [];
    const jobs = new InlineM7Jobs([
      m7ReviewsJob({
        markOverdueTraining: async () => (calls.push('training'), ['a', 'b']),
        announceCapaDueSoon: async () => (calls.push('capa'), ['c']),
      }),
    ]);
    expect(await jobs.run('m7.reviews.daily')).toEqual([{ trainingOverdue: 2, capaDueSoon: 1 }]);
    expect(calls).toEqual(['training', 'capa']);
    expect(await jobs.run('inconnu')).toEqual([]);
  });
});
