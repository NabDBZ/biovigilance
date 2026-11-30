/**
 * API d'agrégats de M4 lue par M8 (`GET /api/v1/m4/aggregate/{complaints,recalls,shortages,
 * rsd-incidents,sales}`, permission technique `m4.aggregate.read`). Lecture seule, sans PII :
 * ni plaignant, ni description, ni client, ni numéro de suivi ; codes, présentations, statuts,
 * dates civiles HE, comptes et unités.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; une fermeture postérieure est
 * masquée (l'enregistrement est rendu ouvert). Ventes : mouvements `sale` hors échantillons,
 * par présentation et par mois (import M4 §11.3).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import {
  dayAsOf,
  dayDiff,
  knownAt,
  monthOf,
  torontoDay,
} from '../../m8-stats/aggregate-host/util.js';

/** Lecteurs de M4. */
export const M4_AGGREGATE_READERS: AggregateReaders<PrismaClient> = {
  complaints: async ({ db, asOf }) => {
    const rows = await db.m4Complaint.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: {
        productPresentationId: true,
        category: true,
        status: true,
        critical: true,
        receivedAt: true,
        closedAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const closed = knownAt(r.closedAt, asOf);
      return {
        dims: {
          presentationId: r.productPresentationId,
          category: r.category,
          status: r.closedAt && !closed ? 'open' : r.status,
          critical: r.critical,
          receivedDay: dayAsOf(r.receivedAt, asOf),
          closedDay: dayAsOf(closed, asOf),
        },
      };
    });
  },

  recalls: async ({ db, asOf }) => {
    const rows = await db.m4Recall.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        recallClass: true,
        hcAssignedClass: true,
        status: true,
        decisionAt: true,
        closedAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const closed = knownAt(r.closedAt, asOf);
      return {
        dims: {
          recallClass: r.hcAssignedClass ?? r.recallClass,
          status: r.closedAt && !closed ? 'open' : r.status,
          decisionDay: dayAsOf(r.decisionAt, asOf),
          closedDay: dayAsOf(closed, asOf),
        },
      };
    });
  },

  shortages: async ({ db, asOf }) => {
    const shortages = await db.m4Shortage.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        productPresentationId: true,
        status: true,
        anticipatedStartDate: true,
        actualStartDate: true,
        actualEndDate: true,
      },
      orderBy: { id: 'asc' },
    });
    const discontinuations = await db.m4Discontinuation.findMany({
      where: { decisionAt: { lte: asOf } },
      select: { productPresentationId: true, status: true, discontinuationDate: true },
      orderBy: { id: 'asc' },
    });
    return [
      ...shortages.map((s) => {
        const end = knownAt(s.actualEndDate, asOf);
        const start = s.actualStartDate ?? s.anticipatedStartDate;
        return {
          dims: {
            presentationId: s.productPresentationId,
            kind: 'shortage',
            status: s.actualEndDate && !end ? 'posted_actual' : s.status,
            startDay: torontoDay(start),
            endDay: dayAsOf(end, asOf),
            durationDays: end ? dayDiff(start, end) : null,
          },
        };
      }),
      ...discontinuations.map((d) => ({
        dims: {
          presentationId: d.productPresentationId,
          kind: 'discontinuation',
          status: d.status,
          startDay: torontoDay(d.discontinuationDate),
          endDay: null,
          durationDays: null,
        },
      })),
    ];
  },

  'rsd-incidents': async ({ db, asOf }) => {
    const rows = await db.m4RsdIncident.findMany({
      where: { createdAt: { lte: asOf } },
      select: { type: true, status: true, day0At: true, closedAt: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const closed = knownAt(r.closedAt, asOf);
      return {
        dims: {
          type: r.type,
          status: r.closedAt && !closed ? 'open' : r.status,
          day0Day: torontoDay(r.day0At),
          closedDay: dayAsOf(closed, asOf),
        },
      };
    });
  },

  sales: async ({ db, asOf }) => {
    const moves = await db.m4StockMovement.findMany({
      where: { type: 'sale', isSample: false, occurredAt: { lte: asOf } },
      select: { qtyUnits: true, occurredAt: true, lotId: true },
      orderBy: { id: 'asc' },
    });
    const lotIds = [...new Set(moves.map((m) => m.lotId))];
    const lots = lotIds.length
      ? await db.m4Lot.findMany({
          where: { id: { in: lotIds } },
          select: { id: true, productPresentationId: true },
        })
      : [];
    const presentationOf = new Map(lots.map((l) => [l.id, l.productPresentationId]));
    return moves.map((m) => ({
      dims: { presentationId: presentationOf.get(m.lotId) ?? null, month: monthOf(m.occurredAt) },
      sum: Math.abs(m.qtyUnits),
    }));
  },
};
