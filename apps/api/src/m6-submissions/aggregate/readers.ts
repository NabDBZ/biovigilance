/**
 * API d'agrégats de M6 lue par M8 (`GET /api/v1/m6/aggregate/{submissions,acks}`, permission
 * technique `m6.aggregate.read`). Lecture seule, sans PII : ni charge utile, ni référence
 * source, ni identifiant de message ; autorité, canal, statut, dates civiles HE.
 *
 * `asOf` : seuls les enregistrements créés avant sont lus ; un envoi ou une réception postérieur
 * est masqué (statut ramené à `queued` ou `sent`). Un accusé est « négatif » s'il s'agit d'un
 * rapport de validation de Santé Canada ou d'un accusé E2B autre que `AA`.
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import type { AggregateReaders } from '../../m8-stats/aggregate-host/host.js';
import { dayAsOf, knownAt } from '../../m8-stats/aggregate-host/util.js';

/** Lecteurs de M6. */
export const M6_AGGREGATE_READERS: AggregateReaders<PrismaClient> = {
  submissions: async ({ db, asOf }) => {
    const rows = await db.submission.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        authority: true,
        channel: true,
        status: true,
        sourceModule: true,
        sentAt: true,
        ackReceivedAt: true,
        hcOfficialReceiptAt: true,
        deemedReceiptDate: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => {
      const sent = knownAt(r.sentAt, asOf);
      const receipt = knownAt(r.hcOfficialReceiptAt ?? r.deemedReceiptDate, asOf);
      const ack = knownAt(r.ackReceivedAt, asOf);
      const status =
        !sent && ['sent', 'acknowledged', 'rejected'].includes(r.status)
          ? 'queued'
          : !ack && ['acknowledged', 'rejected'].includes(r.status)
            ? 'sent'
            : r.status;
      return {
        dims: {
          authority: r.authority,
          channel: r.channel,
          status,
          sourceModule: r.sourceModule,
          sentDay: dayAsOf(sent, asOf),
          receiptDay: dayAsOf(receipt, asOf),
        },
      };
    });
  },

  acks: async ({ db, asOf }) => {
    const rows = await db.m6Acknowledgement.findMany({
      where: { receivedAt: { lte: asOf } },
      select: {
        type: true,
        ackCode: true,
        receivedAt: true,
        transmission: { select: { environment: true } },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => ({
      dims: {
        type: r.type,
        negative: r.type === 'hc_validation_report' || (r.type === 'e2b_ack' && r.ackCode !== 'AA'),
        environment: r.transmission?.environment ?? null,
        receivedDay: dayAsOf(r.receivedAt, asOf),
      },
    }));
  },
};
