// Tâches de M4 (relances des destinataires de rappel ; REQ-M4-009) : calcul des relances dues et
// pilote sans Redis. Données synthétiques.
import { describe, expect, it } from 'vitest';
import { InlineM4JobRunner } from '../src/m4/jobs.js';
import {
  dueFollowUps,
  recallNoticeJob,
  type M4PendingConsignee,
} from '../src/m4/recall-notices/index.js';

const NOTIFIED = '2027-03-10T21:00:00.000Z';
const pending = (followUpCount: number, id = 'c1'): M4PendingConsignee => ({
  recallId: 'r1',
  consigneeId: id,
  notifiedAt: NOTIFIED,
  followUpCount,
});

describe('M4 — relances des destinataires (REQ-M4-009)', () => {
  it('1re relance à 2 j, 2e à 5 j, 3e à 10 j, aucune ensuite', () => {
    const at = (days: number) => new Date(Date.parse(NOTIFIED) + days * 86_400_000);
    expect(dueFollowUps([pending(0)], at(1.9))).toHaveLength(0);
    expect(dueFollowUps([pending(0)], at(2))).toHaveLength(1);
    expect(dueFollowUps([pending(1)], at(4))).toHaveLength(0);
    expect(dueFollowUps([pending(1)], at(5))).toHaveLength(1);
    expect(dueFollowUps([pending(2)], at(10))).toHaveLength(1);
    expect(dueFollowUps([pending(3)], at(30))).toHaveLength(0);
  });

  it('le pilote sans Redis crée les relances dues par le port', async () => {
    const recorded: string[] = [];
    const job = recallNoticeJob({
      pendingConsignees: async () => [pending(0, 'c1'), pending(0, 'c2'), pending(3, 'c3')],
      recordFollowUp: async (_r, c) => {
        recorded.push(c);
      },
    });
    const runner = new InlineM4JobRunner([job]);
    await runner.runAll(new Date('2027-03-13T00:00:00Z'));
    expect(recorded).toEqual(['c1', 'c2']);
    expect(runner.reports).toEqual([{ name: 'recall-follow-ups', report: { followUps: 2 } }]);
  });
});
