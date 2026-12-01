/**
 * API d'agrégats de M7 lue par M8 (`GET /api/v1/m7/aggregate/{sops,training,deviations,capa,
 * validation,gui0063}`, permission technique `m7.aggregate.read`). Lecture seule, sans PII :
 * ni utilisateur, ni description, ni cause racine ; codes de PNF, statuts, dates civiles HE.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; une fermeture, une complétion ou
 * une exécution postérieure est masquée. `gui0063` reprend le tableau GUI-0063 de M7-23 sans
 * recalcul (service `GvpDashboardService`, indicateurs agrégés).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '@biovigil/contracts';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import { dayAsOf, knownAt, torontoDay } from '../../m8-stats/aggregate-host/util.js';

/** Service du tableau GUI-0063 (sous-ensemble utilisé). */
export interface GvpSource {
  gvp(
    ctx: RequestContext,
    raw: unknown,
  ): Promise<{
    indicators: {
      code: string;
      category: string;
      numerator: number;
      denominator: number;
      alert: boolean;
    }[];
  }>;
}

/** Accès de M7 : base et service du tableau GVP. */
export interface M7AggregateDb {
  prisma: PrismaClient;
  gvp?: GvpSource;
}

const DAY_MS = 86_400_000;

/** Lecteurs de M7. */
export const M7_AGGREGATE_READERS: AggregateReaders<M7AggregateDb> = {
  sops: async ({ db: { prisma }, asOf }) => {
    const rows = await prisma.m7Sop.findMany({
      where: { createdAt: { lte: asOf } },
      select: { family: true, status: true, effectiveDate: true, nextReviewAt: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const effective = knownAt(r.effectiveDate, asOf);
      const status = r.status === 'effective' && !effective ? 'approved' : r.status;
      const due = r.nextReviewAt?.getTime();
      const reviewState =
        status !== 'effective' || due === undefined
          ? 'none'
          : due < asOf.getTime()
            ? 'overdue'
            : due <= asOf.getTime() + 30 * DAY_MS
              ? 'due_30d'
              : 'ok';
      return {
        dims: {
          family: r.family,
          status,
          reviewState,
          effectiveDay: dayAsOf(effective, asOf),
          nextReviewDay: torontoDay(r.nextReviewAt),
        },
      };
    });
  },

  training: async ({ db: { prisma }, asOf }) => {
    const rows = await prisma.m7TrainingAssignment.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        userId: true,
        sopId: true,
        status: true,
        dueAt: true,
        completedAt: true,
      },
      orderBy: { id: 'asc' },
    });
    // Comptes désactivés exclus (indicateur KPI-M8-041) ; l'identité n'est jamais renvoyée.
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const inactive = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds }, NOT: { status: 'active' } },
          select: { id: true },
        })
      : [];
    const skip = new Set(inactive.map((u) => u.id));
    const sops = await prisma.m7Sop.findMany({ select: { id: true, code: true } });
    const codeOf = new Map(sops.map((x) => [x.id, x.code]));
    return rows
      .filter((r) => !skip.has(r.userId))
      .map((r) => {
        const done = knownAt(r.completedAt, asOf);
        const status = r.status === 'completed' && !done ? 'assigned' : r.status;
        return {
          dims: {
            sopCode: codeOf.get(r.sopId) ?? null,
            status,
            dueDay: torontoDay(r.dueAt),
            completedDay: dayAsOf(done, asOf),
            overdue: status === 'assigned' && r.dueAt.getTime() < asOf.getTime(),
          },
        };
      });
  },

  deviations: async ({ db: { prisma }, asOf }) => {
    const rows = await prisma.m7Deviation.findMany({
      where: { createdAt: { lte: asOf } },
      select: { source: true, status: true, detectedAt: true, closedAt: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const closed = knownAt(r.closedAt, asOf);
      return {
        dims: {
          source: r.source,
          status: r.closedAt && !closed ? 'open' : r.status,
          detectedDay: dayAsOf(r.detectedAt, asOf),
          closedDay: dayAsOf(closed, asOf),
        },
      };
    });
  },

  capa: async ({ db: { prisma }, asOf }) => {
    const rows = await prisma.m7Capa.findMany({
      where: { createdAt: { lte: asOf } },
      select: { sourceType: true, status: true, dueAt: true, implementedAt: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const done = knownAt(r.implementedAt, asOf);
      return {
        dims: {
          sourceType: r.sourceType,
          status: r.implementedAt && !done ? 'in_progress' : r.status,
          dueDay: torontoDay(r.dueAt),
          implementedDay: dayAsOf(done, asOf),
        },
      };
    });
  },

  validation: async ({ db: { prisma }, asOf }) => {
    const executions = await prisma.m7TestExecution.findMany({
      where: { executedAt: { lte: asOf } },
      select: { testCaseId: true, result: true, executedAt: true },
      orderBy: [{ executedAt: 'asc' }, { id: 'asc' }],
    });
    // Dernière exécution de chaque test à `asOf`.
    const latest = new Map<string, string>();
    for (const e of executions) latest.set(e.testCaseId, e.result);
    const cases = await prisma.m7TestCase.findMany({
      where: { createdAt: { lte: asOf }, active: true },
      select: { id: true, reqCodes: true },
    });
    const passing = new Set<string>();
    for (const c of cases) {
      if (latest.get(c.id) === 'pass') c.reqCodes.forEach((code) => passing.add(code));
    }
    const reqs = await prisma.m7Requirement.findMany({
      where: { firstSeenAt: { lte: asOf } },
      select: { code: true, status: true, withdrawnAt: true },
      orderBy: { code: 'asc' },
    });
    return [
      ...[...latest.values()].map((result) => ({
        dims: { kind: 'test_execution', result, reqStatus: null, covered: null },
      })),
      ...reqs
        .filter((r) => !knownAt(r.withdrawnAt, asOf))
        .map((r) => ({
          dims: {
            kind: 'requirement',
            result: null,
            reqStatus: r.status,
            covered: passing.has(r.code),
          },
        })),
    ];
  },

  gui0063: async ({ db, asOf, request, from, to }) => {
    if (!db.gvp || !request) return [];
    const toDay = to ?? torontoDay(asOf) ?? asOf.toISOString().slice(0, 10);
    const fromDay = from ?? torontoDay(new Date(asOf.getTime() - 90 * DAY_MS)) ?? toDay;
    const res = await db.gvp.gvp(request, { from: fromDay, to: toDay, asOf: asOf.toISOString() });
    return res.indicators.map((i) => ({
      dims: {
        code: i.code,
        category: i.category,
        numerator: i.numerator,
        denominator: i.denominator,
        alert: i.alert,
      },
    }));
  },
};
