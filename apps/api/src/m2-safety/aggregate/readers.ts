/**
 * API d'agrégats de M2 lue par M8 (`GET /api/v1/m2/aggregate/{signals,foreign-actions,
 * risk-communications,rmp-commitments,exposure}`, permission technique `m2.aggregate.read`).
 * Lecture seule, sans PII : ni titre, ni justification, ni texte libre ; identifiants de
 * substance, codes, statuts, dates civiles HE et durées seulement.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; une date postérieure est masquée
 * (un état fermé ou complété après `asOf` est rendu ouvert).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import { dayAsOf, dayDiff, knownAt, num, torontoDay } from '../../m8-stats/aggregate-host/util.js';

/** Lecteurs de M2. */
export const M2_AGGREGATE_READERS: AggregateReaders<PrismaClient> = {
  signals: async ({ db, asOf }) => {
    const rows = await db.m2Signal.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: {
        substanceId: true,
        status: true,
        sourceType: true,
        detectedAt: true,
        validatedAt: true,
        closedAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const closed = knownAt(r.closedAt, asOf);
      const validatedAt = knownAt(r.validatedAt, asOf);
      // Un signal fermé après `asOf` est rendu ouvert (état à `asOf`).
      const status = r.status === 'closed' && !closed ? 'validated' : r.status;
      return {
        dims: {
          substanceId: r.substanceId,
          status,
          validated: !!validatedAt,
          sourceType: r.sourceType,
          openedDay: dayAsOf(r.detectedAt, asOf),
          closedDay: dayAsOf(closed, asOf),
        },
      };
    });
  },

  'foreign-actions': async ({ db, asOf }) => {
    const rows = await db.m2ForeignAction.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: {
        substanceId: true,
        country: true,
        status: true,
        awarenessAt: true,
        submittedAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const notified = knownAt(r.submittedAt, asOf);
      return {
        dims: {
          substanceId: r.substanceId,
          country: r.country,
          status: notified || r.status !== 'submitted' ? r.status : 'notice_approved',
          awarenessDay: dayAsOf(r.awarenessAt, asOf),
          notifiedDay: dayAsOf(notified, asOf),
          delayDays: notified ? dayDiff(r.awarenessAt, notified) : null,
        },
      };
    });
  },

  'risk-communications': async ({ db, asOf }) => {
    const rows = await db.m2RiskCommunication.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: { substanceId: true, type: true, status: true, disseminatedAt: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const at = knownAt(r.disseminatedAt, asOf);
      return {
        dims: {
          substanceId: r.substanceId,
          type: r.type,
          status: !at && r.status === 'disseminated' ? 'signed' : r.status,
          disseminatedDay: dayAsOf(at, asOf),
        },
      };
    });
  },

  'rmp-commitments': async ({ db, asOf }) => {
    const rows = await db.m2RmpCommitment.findMany({
      where: { rmp: { createdAt: { lte: asOf } }, deletedAt: null },
      select: { kind: true, status: true, dueAt: true, completedAt: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const done = knownAt(r.completedAt, asOf);
      // État à `asOf` : complété si la complétion est connue ; en retard si l'échéance est passée.
      const status = done
        ? 'completed'
        : r.status === 'waived'
          ? 'waived'
          : r.dueAt && r.dueAt.getTime() < asOf.getTime()
            ? 'overdue'
            : r.status === 'completed' || r.status === 'overdue'
              ? 'in_progress'
              : r.status;
      return {
        dims: {
          kind: r.kind,
          status,
          dueDay: torontoDay(r.dueAt),
          completedDay: dayAsOf(done, asOf),
        },
      };
    });
  },

  exposure: async ({ db, asOf }) => {
    const rows = await db.m2ExposureDataset.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: {
        substanceId: true,
        periodStart: true,
        periodEnd: true,
        method: true,
        patientYears: true,
        validatedAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => ({
      dims: {
        substanceId: r.substanceId,
        periodStart: torontoDay(r.periodStart),
        periodEnd: torontoDay(r.periodEnd),
        validated: !!knownAt(r.validatedAt, asOf),
        method: r.method,
      },
      sum: num(r.patientYears),
    }));
  },
};
