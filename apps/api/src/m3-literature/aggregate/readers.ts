/**
 * API d'agrégats de M3 lue par M8 (`GET /api/v1/m3/aggregate/{runs,screening}`, permission
 * technique `m3.aggregate.read`). Lecture seule, sans PII : ni titre d'article, ni requête, ni
 * nom de relecteur ; identifiants de stratégie et de substance, statuts, dates civiles HE.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; une exécution terminée après `asOf`
 * est rendue planifiée.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import { dayAsOf, knownAt, torontoDay } from '../../m8-stats/aggregate-host/util.js';

/** Lecteurs de M3. */
export const M3_AGGREGATE_READERS: AggregateReaders<PrismaClient> = {
  runs: async ({ db, asOf }) => {
    const rows = await db.m3LitRun.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        strategyId: true,
        status: true,
        scheduledFor: true,
        completedAt: true,
        strategy: { select: { substanceId: true, frequencyDays: true, status: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const done = knownAt(r.completedAt, asOf);
      return {
        dims: {
          strategyId: r.strategyId,
          substanceId: r.strategy.substanceId,
          frequencyDays: r.strategy.frequencyDays,
          strategyStatus: r.strategy.status,
          runStatus: r.status === 'completed' && !done ? 'scheduled' : r.status,
          scheduledDay: torontoDay(r.scheduledFor),
          completedDay: dayAsOf(done, asOf),
        },
      };
    });
  },

  screening: async ({ db, asOf }) => {
    const screened = await db.m3Screening.findMany({
      where: { decidedAt: { lte: asOf }, supersededById: null },
      select: { substanceId: true, decidedAt: true },
      orderBy: { id: 'asc' },
    });
    const created = await db.m3ArticleOutcome.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null, m1CaseId: { not: null } },
      select: { substanceId: true, handedOffAt: true, createdAt: true },
      orderBy: { id: 'asc' },
    });
    return [
      ...screened.map((s) => ({
        dims: { substanceId: s.substanceId, kind: 'screened', day: dayAsOf(s.decidedAt, asOf) },
      })),
      ...created.map((o) => ({
        dims: {
          substanceId: o.substanceId,
          kind: 'case_created',
          day: dayAsOf(o.handedOffAt ?? o.createdAt, asOf),
        },
      })),
    ];
  },
};
