/**
 * API d'agrégats de M0 lue par M8 (`GET /api/v1/m0/aggregate/{deadlines,signatures,documents}`,
 * permission technique `core.aggregate.read`). Lecture seule, sans PII : aucun titre, aucun nom,
 * aucune justification (texte libre) ; codes, statuts, dates civiles HE et durées seulement.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; une échéance respectée ou manquée
 * après `asOf` est rendue `open` ; un état de signature postérieur est rendu `pending`.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import {
  dayAsOf,
  hoursDiff,
  knownAt,
  dayDiff,
  torontoDay,
} from '../../m8-stats/aggregate-host/util.js';

type Rule = { legalBasis?: string; evidenceKinds?: string[] } | null;

/** Lecteurs de M0. */
export const M0_AGGREGATE_READERS: AggregateReaders<PrismaClient> = {
  deadlines: async ({ db, asOf }) => {
    const rows = await db.deadline.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        ruleCode: true,
        module: true,
        status: true,
        dueAt: true,
        day0At: true,
        day0: true,
        metAt: true,
        lateByMinutes: true,
        updatedAt: true,
        ruleSnapshot: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const rule = (r.ruleSnapshot ?? null) as Rule;
      const closed = r.status === 'met' || r.status === 'missed';
      const settled = closed ? knownAt(r.metAt ?? r.updatedAt, asOf) : knownAt(r.updatedAt, asOf);
      // Un état clos après `asOf` est rendu ouvert (reproductibilité).
      const status = r.status !== 'open' && !settled ? 'open' : r.status;
      const met = status === 'met' ? knownAt(r.metAt, asOf) : null;
      const late = status === 'missed' || (status === 'met' && (r.lateByMinutes ?? 0) > 0);
      const transmission = (rule?.evidenceKinds ?? []).includes('submission_ack');
      return {
        dims: {
          ruleCode: r.ruleCode,
          module: r.module,
          status,
          dueDay: torontoDay(r.dueAt),
          metDay: met ? dayAsOf(met, asOf) : null,
          late,
          internal: /intern/i.test(rule?.legalBasis ?? ''),
          transmission,
          day0ToMetHours: met ? hoursDiff(r.day0At ?? r.day0, met) : null,
          lateByMinutes: late && status === 'met' ? (r.lateByMinutes ?? 0) : null,
        },
      };
    });
  },

  signatures: async ({ db, asOf }) => {
    const steps = await db.signatureStep.findMany({
      where: { documentVersion: { createdAt: { lte: asOf } } },
      select: {
        status: true,
        meaning: true,
        signatureId: true,
        documentVersion: { select: { createdAt: true, document: { select: { module: true } } } },
      },
      orderBy: { id: 'asc' },
    });
    const sigIds = steps.map((s) => s.signatureId).filter((x): x is string => !!x);
    const sigs = sigIds.length
      ? await db.signature.findMany({
          where: { id: { in: sigIds } },
          select: { id: true, signedAt: true },
        })
      : [];
    const signedAt = new Map(sigs.map((s) => [s.id, s.signedAt]));
    return steps.map((s) => {
      const doneAt = s.signatureId ? signedAt.get(s.signatureId) : undefined;
      const status =
        s.status !== 'pending' && doneAt && !knownAt(doneAt, asOf) ? 'pending' : s.status;
      return {
        dims: {
          status,
          meaning: s.meaning,
          module: s.documentVersion.document.module,
          openedDay: dayAsOf(s.documentVersion.createdAt, asOf),
          ageDays: status === 'pending' ? dayDiff(s.documentVersion.createdAt, asOf) : null,
        },
      };
    });
  },

  documents: async ({ db, asOf }) => {
    const docs = await db.document.findMany({
      where: { createdAt: { lte: asOf }, deletedAt: null },
      select: {
        type: true,
        module: true,
        lifecycle: true,
        versions: {
          where: { createdAt: { lte: asOf } },
          select: { status: true, createdAt: true },
        },
      },
      orderBy: { id: 'asc' },
    });
    return docs.map((d) => {
      const last = [...d.versions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      return {
        dims: {
          type: d.type,
          module: d.module,
          lifecycle: d.lifecycle,
          versionStatus: last?.status ?? null,
        },
      };
    });
  },
};
