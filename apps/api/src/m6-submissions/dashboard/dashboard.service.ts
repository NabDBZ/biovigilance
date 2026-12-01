/**
 * Tableau de bord de M6 (`GET /dashboard`, lot M6-26 ; §9) : transmissions par autorité et par
 * mois, délai médian envoi → *ACK Receipt*, taux de rejet de validation de Santé Canada, accusés
 * en retard, envois manuels sans preuve, certificats à moins de 60 jours, part des envois faits
 * avant l'échéance amont, canaux en panne. Agrégats sans PII.
 *
 * Limite de contrat : sans donnée, les taux valent 0 (le schéma n'admet pas `null`).
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import { m6DashboardQuerySchema, type m6DashboardSchema } from '@biovigil/contracts/m6';
import type { z } from 'zod';
import { parseM6Input, type M6Platform } from '../common/platform.js';
import type { M6Store } from '../store/store.js';
import { torontoMidnightOf } from '../deadlines/deadlines.service.js';
import { nextActionOfTransmission } from './board.service.js';

/** Indicateurs du tableau de bord. */
export type M6DashboardView = z.infer<typeof m6DashboardSchema>;

const DAY = 86_400_000;

/** Mois `AAAA-MM` (heure de l'Est) d'un instant. */
export function monthOf(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).slice(0, 7);
}

/** Médiane d'une liste de nombres (`null` si vide). */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? (v[mid] as number) : ((v[mid - 1] as number) + (v[mid] as number)) / 2;
}

/** Tableau de bord. */
export class DashboardService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /** `GET /dashboard`. */
  async dashboard(ctx: RequestContext, rawQuery: unknown): Promise<M6DashboardView> {
    const q = parseM6Input(m6DashboardQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.dashboard.read');
    const from = torontoMidnightOf(q.from);
    const nextDay = new Date(Date.parse(`${q.to}T12:00:00Z`) + DAY).toISOString().slice(0, 10);
    const to = new Date(torontoMidnightOf(nextDay).getTime() - 1);
    const now = this.p.clock.now();
    const inPeriod = (d: Date) => d >= from && d <= to;

    const byKey = new Map<string, { authority: string; month: string; count: number }>();
    const latencies: number[] = [];
    let reachedHc = 0;
    let rejected = 0;
    let overdue = 0;
    let manualNoProof = 0;
    let beforeTotal = 0;
    let beforeOk = 0;
    for (const t of await this.store.listTransmissions({})) {
      if (t.status === 'cancelled') continue;
      const s = await this.store.getSubmission(t.submissionId);
      const marker = t.sentAt ?? t.queuedAt;
      if (inPeriod(marker) && s) {
        const month = monthOf(marker);
        const key = `${s.authority}|${month}`;
        const row = byKey.get(key) ?? { authority: s.authority, month, count: 0 };
        row.count += 1;
        byKey.set(key, row);
        if (t.sentAt && t.hcOfficialReceiptAt) {
          latencies.push((t.hcOfficialReceiptAt.getTime() - t.sentAt.getTime()) / 60_000);
        }
        if (['hc_receipt_received', 'accepted', 'hc_validation_failed'].includes(t.status)) {
          reachedHc += 1;
          if (t.status === 'hc_validation_failed') rejected += 1;
        }
        if (t.sentAt && s.deadlineId && this.p.deadlines) {
          const d = await this.p.deadlines.get(ctx, s.deadlineId);
          if (d) {
            beforeTotal += 1;
            if (t.sentAt.getTime() <= Date.parse(d.dueAt)) beforeOk += 1;
          }
        }
      }
      const action = nextActionOfTransmission(t, now);
      if (action === 'contact_cesg' || action === 'contact_esg_helpdesk') overdue += 1;
      if (t.status === 'manual_pending') manualNoProof += 1;
    }
    const certs = (await this.store.listCertificates()).filter(
      (c) => c.status === 'active' && c.notAfter.getTime() - now.getTime() <= 60 * DAY,
    ).length;
    const down = new Set(
      (await this.store.listOutages()).filter((o) => !o.endedAt).map((o) => o.channel),
    ).size;
    const med = median(latencies);
    return {
      from: q.from,
      to: q.to,
      transmissionsByAuthorityMonth: [...byKey.values()]
        .sort((a, b) =>
          a.month === b.month
            ? a.authority.localeCompare(b.authority)
            : a.month.localeCompare(b.month),
        )
        .map((r) => ({ authority: r.authority as never, month: r.month, count: r.count })),
      medianSendToHcReceiptMinutes: med === null ? null : Math.round(med * 10) / 10,
      hcValidationRejectionRate:
        reachedHc === 0 ? 0 : Math.round((rejected / reachedHc) * 1000) / 1000,
      overdueAcknowledgements: overdue,
      manualSendsWithoutProof: manualNoProof,
      certificatesExpiringWithin60Days: certs,
      sentBeforeUpstreamDeadlineRate:
        beforeTotal === 0 ? 0 : Math.round((beforeOk / beforeTotal) * 1000) / 1000,
      channelsDown: down,
    };
  }
}
