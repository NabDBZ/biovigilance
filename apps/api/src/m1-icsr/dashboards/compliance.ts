/**
 * Indicateurs de conformité (lot M1-31, §9.10, REQ-M1-035) : calcul pur à partir de faits sans PII
 * (échéances, messages, réceptions, échanges, suivis, indicateurs de cas). Le taux de respect des
 * 15 jours compare les déclarations faites à temps aux déclarables, regroupées par mois, produit,
 * présentation (DIN), source, partenaire et règle, avec la cible interne ; chaque retard reçoit une
 * cause (partenaire, interne, technique, rejet d'ACK).
 *
 * @packageDocumentation
 */
import type { complianceDashboardSchema } from '@biovigil/contracts/m1';
import type { z } from 'zod';

/** Tableau de bord (contrat). */
export type ComplianceDashboard = z.infer<typeof complianceDashboardSchema>;

/** Cible interne du taux de déclaration à temps (valeur prudente : 100 %, aucune tolérance). */
export const M1_ON_TIME_TARGET = 1;

/** Cause d'un retard. */
export type LateCause = 'partner' | 'internal' | 'technical' | 'ack_rejection';

/** Échéance de déclaration de 15 jours d'un cas (une par règle). */
export interface ReportableFact {
  caseNumber: string;
  rule: string;
  dueAt: string;
  /** Soumission : `metAt` de l'échéance (réception officielle) ou envoi ; absente si non faite. */
  submittedAt?: string;
  status: 'open' | 'met' | 'missed' | 'waived';
  day0At: string;
  month: string;
  productId?: string;
  presentationId?: string;
  source: string;
  partnerId?: string;
  ackRejected: boolean;
  technicalFailure: boolean;
  partnerDelayed: boolean;
}

/** Entrées du calcul. */
export interface ComplianceInput {
  from: string;
  to: string;
  groupBy: ComplianceDashboard['groupBy'];
  now: string;
  reportables: ReportableFact[];
  /** Nombre d'ACK reçus par groupe (rejets et total), clé = clé de groupe. */
  ackTotals: Record<string, { rejected: number; total: number }>;
  partnerExchanges: { partnerId: string; late: boolean }[];
  openFollowUps: number;
  pregnanciesInFollowUp: number;
  channels: string[];
  controlledSubstanceCases: number;
  situations: string[];
}

const DAY = 86_400_000;
const median = (xs: number[]): number | undefined => {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/** Clé de regroupement d'une échéance. */
export function groupKey(f: ReportableFact, by: ComplianceDashboard['groupBy']): string {
  switch (by) {
    case 'month':
      return f.month;
    case 'product':
      return f.productId ?? 'unknown';
    case 'din':
      return f.presentationId ?? 'unknown';
    case 'source':
      return f.source;
    case 'partner':
      return f.partnerId ?? 'biomed';
    case 'rule':
      return f.rule;
  }
}

const isLate = (f: ReportableFact, now: string): boolean =>
  f.status === 'missed' ||
  (f.submittedAt
    ? Date.parse(f.submittedAt) > Date.parse(f.dueAt)
    : f.status === 'open' && Date.parse(now) > Date.parse(f.dueAt));

/** Cause d'un retard (le rejet d'ACK l'emporte, puis la panne technique, puis le partenaire). */
export function lateCause(f: ReportableFact): LateCause {
  if (f.ackRejected) return 'ack_rejection';
  if (f.technicalFailure) return 'technical';
  if (f.partnerDelayed) return 'partner';
  return 'internal';
}

/** Calcule le tableau de bord. */
export function computeCompliance(i: ComplianceInput): ComplianceDashboard {
  const done = i.reportables.filter((f) => f.status !== 'waived');
  const groups = new Map<string, ReportableFact[]>();
  for (const f of done) {
    const k = groupKey(f, i.groupBy);
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const causes = new Map<LateCause, { count: number; lateDays: number }>();
  const byRule = new Map<string, number>();
  for (const f of done) {
    byRule.set(f.rule, (byRule.get(f.rule) ?? 0) + 1);
    if (!isLate(f, i.now)) continue;
    const c = lateCause(f);
    const end = Date.parse(f.submittedAt ?? i.now);
    const days = Math.max(1, Math.ceil((end - Date.parse(f.dueAt)) / DAY));
    const cur = causes.get(c) ?? { count: 0, lateDays: 0 };
    causes.set(c, { count: cur.count + 1, lateDays: cur.lateDays + days });
  }
  const open = done.filter((f) => f.status === 'open' && Date.parse(f.dueAt) >= Date.parse(i.now));
  const within = (f: ReportableFact, days: number) =>
    Date.parse(f.dueAt) - Date.parse(i.now) <= days * DAY;
  const partners = new Map<string, { exchanges: number; late: number }>();
  for (const e of i.partnerExchanges) {
    const cur = partners.get(e.partnerId) ?? { exchanges: 0, late: 0 };
    partners.set(e.partnerId, { exchanges: cur.exchanges + 1, late: cur.late + (e.late ? 1 : 0) });
  }
  const count = <T extends string>(xs: T[]) =>
    [...new Set(xs)].sort().map((k) => ({ key: k, count: xs.filter((x) => x === k).length }));
  return {
    from: i.from,
    to: i.to,
    groupBy: i.groupBy,
    targetOnTimeRate: M1_ON_TIME_TARGET,
    groups: [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, fs]) => {
        const late = fs.filter((f) => isLate(f, i.now)).length;
        const onTime = fs.filter((f) => !isLate(f, i.now) && f.status === 'met').length;
        const decided = onTime + late;
        const days = fs
          .filter((f) => f.submittedAt)
          .map((f) => (Date.parse(f.submittedAt as string) - Date.parse(f.day0At)) / DAY);
        const ack = i.ackTotals[key];
        const m = median(days);
        return {
          key,
          reportable: fs.length,
          submittedOnTime: onTime,
          ...(decided > 0 ? { onTimeRate: onTime / decided } : {}),
          late,
          ...(m !== undefined ? { medianDay0ToSubmissionDays: Math.round(m * 10) / 10 } : {}),
          ...(ack && ack.total > 0 ? { ackRejectionRate: ack.rejected / ack.total } : {}),
        };
      }),
    lateCauses: [...causes.entries()].map(([cause, v]) => ({ cause, ...v })),
    dueSoon: {
      atJ5: open.filter((f) => within(f, 5)).length,
      atJ2: open.filter((f) => within(f, 2)).length,
    },
    partnerTimeliness: [...partners.entries()].map(([partnerId, v]) => ({
      partnerId: partnerId as never,
      ...v,
    })),
    openFollowUps: i.openFollowUps,
    pregnanciesInFollowUp: i.pregnanciesInFollowUp,
    volumeByChannel: count(i.channels).map((c) => ({ channel: c.key as never, count: c.count })),
    controlledSubstanceCases: i.controlledSubstanceCases,
    specialSituations: count(i.situations).map((s) => ({
      situation: s.key as never,
      count: s.count,
    })),
    byRule: [...byRule.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ruleCode, n]) => ({ ruleCode: ruleCode as never, count: n })),
  };
}
