// Tâches de M4 (relances des destinataires de rappel ; REQ-M4-009) : calcul des relances dues et
// pilote sans Redis. Données synthétiques.
import { describe, expect, it } from 'vitest';
import { InlineM4JobRunner } from '../src/m4/jobs.js';
import { importPickupJob } from '../src/m4/imports/index.js';
import { shortageForecastJob, torontoDay } from '../src/m4/shortage-forecast/index.js';
import { lastDayOfMonth, previousPeriod, rsdMonthlyJob } from '../src/m4/rsd-monthly/index.js';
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

describe('M4 — prévision quotidienne des pénuries (REQ-M4-021)', () => {
  it('recalcule chaque DIN suivi à la date HE et compte les signaux', async () => {
    const seen: string[] = [];
    const runner = new InlineM4JobRunner([
      shortageForecastJob({
        presentations: async () => ['p1', 'p2'],
        run: async (id, today) => {
          seen.push(`${id}@${today}`);
          return id === 'p2';
        },
      }),
    ]);
    await runner.runAll(new Date('2027-01-05T03:00:00Z'));
    expect(seen).toEqual(['p1@2027-01-04', 'p2@2027-01-04']);
    expect(runner.reports[0]!.report).toEqual({ presentations: 2, signals: 1 });
    expect(torontoDay(new Date('2027-07-01T03:59:00Z'))).toBe('2027-06-30');
  });
});

describe('M4 — rapport mensuel RSD (REQ-M4-050, REQ-M4-052)', () => {
  it('inventaire le dernier jour du mois, brouillon le 3 du mois suivant', async () => {
    const calls: string[] = [];
    const job = rsdMonthlyJob({
      facilities: async () => ['f1'],
      scheduleMonthEndCount: async (f, d) => {
        calls.push(`count:${f}:${d}`);
      },
      generateDraft: async (f, p) => {
        calls.push(`draft:${f}:${p}`);
      },
    });
    await new InlineM4JobRunner([job]).runAll(new Date('2027-02-28T15:00:00Z'));
    await new InlineM4JobRunner([job]).runAll(new Date('2027-03-03T15:00:00Z'));
    await new InlineM4JobRunner([job]).runAll(new Date('2027-03-10T15:00:00Z'));
    expect(calls).toEqual(['count:f1:2027-02-28', 'draft:f1:2027-02']);
    expect(lastDayOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(previousPeriod('2027-01-03')).toBe('2026-12');
  });
});

describe('M4 — relève SFTP des imports (§11.3)', () => {
  it('dépose les fichiers accompagnés de leur manifeste et laisse les autres', async () => {
    const files = [
      '/inbound/m4/sales/sales_20270110_1.csv',
      '/inbound/m4/sales/sales_20270110_1.csv.manifest.json',
      '/inbound/m4/sales/sales_20270110_2.csv',
    ];
    const submitted: string[] = [];
    const archived: string[] = [];
    const runner = new InlineM4JobRunner([
      importPickupJob({
        list: async () => files,
        read: async (p) => `contenu:${p}`,
        archive: async (p) => {
          archived.push(p);
        },
        submit: async (f) => {
          submitted.push(f.name);
        },
      }),
    ]);
    await runner.runAll();
    expect(submitted).toEqual(['sales_20270110_1.csv']);
    expect(archived).toHaveLength(2);
    expect(runner.reports[0]!.report).toEqual({ submitted: 1, skipped: 1 });
  });
});
