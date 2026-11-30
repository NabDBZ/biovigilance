/**
 * API d'agrégats de M5 lue par M8 (`GET /api/v1/m5/aggregate/{authorizations,milestones,fees,
 * market}`, permission technique `m5.aggregate.read`). Lecture seule, sans PII : ni numéro de
 * dossier, ni note, ni contrepartie ; sous-types, statuts, dates civiles HE, écarts et frais.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; une décision ou une date réelle
 * postérieure est masquée. Jalons : plan de référence gelé le plus récent à `asOf`.
 * Frais : factures émises (CAD) ; « payé » si le paiement est connu à `asOf`.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import { dayAsOf, dayDiff, knownAt, num, torontoDay } from '../../m8-stats/aggregate-host/util.js';

const MARKET_SUBTYPES = ['ramq_listing', 'right_to_sell', 'market_notification'] as const;

/** Lecteurs de M5. */
export const M5_AGGREGATE_READERS: AggregateReaders<PrismaClient> = {
  authorizations: async ({ db, asOf }) => {
    const rows = await db.m5AuthorizationDetail.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: {
        subtype: true,
        status: true,
        authority: true,
        serviceStandardCode: true,
        submittedAt: true,
        acknowledgedAt: true,
        clockStoppedDays: true,
        decisionAt: true,
      },
      orderBy: { id: 'asc' },
    });
    const standards = await db.m5ServiceStandard.findMany({
      where: { status: 'approved' },
      select: { code: true, totalDays: true, version: true },
    });
    const totalDays = new Map<string, number>();
    for (const s of [...standards].sort((a, b) => a.version - b.version)) {
      totalDays.set(s.code, s.totalDays);
    }
    return rows.map((r) => {
      const decided = knownAt(r.decisionAt, asOf);
      const standard = r.serviceStandardCode ? totalDays.get(r.serviceStandardCode) : undefined;
      const elapsed = decided ? dayDiff(r.acknowledgedAt ?? r.submittedAt, decided) : null;
      return {
        dims: {
          subtype: r.subtype,
          status: r.decisionAt && !decided ? 'in_review' : r.status,
          authority: r.authority,
          decisionDay: dayAsOf(decided, asOf),
          // Hors arrêts d'horloge (M5) ; indéterminé sans norme ni date de départ.
          withinStandard:
            standard !== undefined && elapsed !== null
              ? elapsed - r.clockStoppedDays <= standard
              : null,
        },
      };
    });
  },

  milestones: async ({ db, asOf }) => {
    const baseline = await db.m5Baseline.findFirst({
      where: { status: { in: ['frozen'] }, frozenAt: { lte: asOf } },
      orderBy: { frozenAt: 'desc' },
      select: { id: true },
    });
    if (!baseline) return [];
    const rows = await db.m5Milestone.findMany({
      where: { baselineId: baseline.id, deletedAt: null },
      select: {
        kind: true,
        status: true,
        critical: true,
        baseEndDate: true,
        actualEndDate: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const actual = knownAt(r.actualEndDate, asOf);
      return {
        dims: {
          kind: r.kind,
          status: r.status === 'done' && !actual ? 'in_progress' : r.status,
          critical: r.critical,
          baseEndDay: torontoDay(r.baseEndDate),
          actualEndDay: dayAsOf(actual, asOf),
          slipDays: actual ? dayDiff(r.baseEndDate, actual) : null,
        },
      };
    });
  },

  fees: async ({ db, asOf }) => {
    const rows = await db.m5AuthorizationDetail.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null, feeInvoicedCad: { not: null } },
      select: {
        feeCode: true,
        feeInvoicedCad: true,
        feePaidAt: true,
        submittedAt: true,
        createdAt: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => ({
      dims: {
        feeCode: r.feeCode,
        day: torontoDay(r.submittedAt ?? r.createdAt),
        paid: !!knownAt(r.feePaidAt, asOf),
      },
      sum: num(r.feeInvoicedCad),
    }));
  },

  market: async ({ db, asOf }) => {
    const rows = await db.m5AuthorizationDetail.findMany({
      where: {
        createdAt: { lte: asOf },
        deletedAt: null,
        subtype: { in: [...MARKET_SUBTYPES] },
      },
      select: {
        subtype: true,
        status: true,
        presentations: { select: { productPresentationId: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.flatMap((r) => {
      const ids = r.presentations.map((p) => p.productPresentationId);
      return (ids.length ? ids : [null]).map((presentationId) => ({
        dims: { presentationId, type: r.subtype, status: r.status },
      }));
    });
  },
};
