/**
 * Règles d'affichage de M5 (pures, testées) : prochaine action d'une autorisation selon son état
 * (§3.2), responsable par défaut (§4), échéance affichée, ton des pastilles, géométrie du Gantt.
 *
 * @packageDocumentation
 */
import type { M5AuthStatus, M5AuthSubtype, M5MilestoneStatus } from '@biovigil/contracts/m5';

/** Clé i18n d'une action (`m5.actions.<event>`). */
export type M5ActionKey =
  | 'start'
  | 'submit'
  | 'acknowledge'
  | 'accept'
  | 'issue'
  | 'respond'
  | 'activate'
  | 'renew'
  | 'reinstate';

/** Prochaine action selon l'état (§3.2). */
export function nextAction(status: M5AuthStatus): M5ActionKey | null {
  const map: Partial<Record<M5AuthStatus, M5ActionKey>> = {
    planned: 'start',
    in_preparation: 'submit',
    submitted: 'acknowledge',
    screening: 'accept',
    in_review: 'issue',
    clock_stopped: 'respond',
    issued: 'activate',
    renewal_due: 'renew',
    suspended: 'reinstate',
  };
  return map[status] ?? null;
}

/** Rôle responsable par défaut (permis RSD : `qp_rsd` ; sinon `regulatory_affairs`). */
export function ownerRole(subtype: M5AuthSubtype): 'qp_rsd' | 'regulatory_affairs' {
  return subtype === 'import_permit' || subtype === 'export_permit'
    ? 'qp_rsd'
    : 'regulatory_affairs';
}

/** Échéance affichée : norme de Santé Canada, sinon dépôt prévu, sinon expiration. */
export function displayedDue(a: {
  standardDueAt: string | null;
  plannedSubmissionAt: string | null;
  expiresAt: string | null;
  submittedAt: string | null;
  decisionAt: string | null;
}): { kind: 'standard' | 'planned' | 'expiry'; at: string } | null {
  if (a.standardDueAt && !a.decisionAt) return { kind: 'standard', at: a.standardDueAt };
  if (a.plannedSubmissionAt && !a.submittedAt)
    return { kind: 'planned', at: a.plannedSubmissionAt };
  if (a.expiresAt) return { kind: 'expiry', at: a.expiresAt };
  return null;
}

/** Ton de pastille d'une autorisation. */
export function authTone(
  status: M5AuthStatus | null,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  if (!status) return 'neutral';
  if (['active', 'issued', 'not_required'].includes(status)) return 'success';
  if (['refused', 'expired', 'suspended', 'cancelled', 'withdrawn'].includes(status))
    return 'danger';
  if (['clock_stopped', 'renewal_due'].includes(status)) return 'warning';
  if (['submitted', 'screening', 'in_review'].includes(status)) return 'info';
  return 'neutral';
}

/** Ton d'un jalon. */
export function milestoneTone(
  status: M5MilestoneStatus,
): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'done') return 'success';
  if (status === 'late') return 'danger';
  if (status === 'at_risk') return 'warning';
  if (status === 'in_progress') return 'info';
  return 'neutral';
}

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Échelle du Gantt : bornes et position en % d'une date. */
export function ganttScale(dates: readonly string[]): {
  from: string;
  to: string;
  pct: (d: string) => number;
} {
  const sorted = [...dates].sort();
  const from = sorted[0] ?? '2026-12-01';
  const to = sorted.at(-1) ?? from;
  const span = Math.max(DAY, ms(to) - ms(from));
  return { from, to, pct: (d) => Math.max(0, Math.min(100, ((ms(d) - ms(from)) / span) * 100)) };
}

/** Écart en jours affiché avec signe (« +61 j », « −11 j », « 0 j »). */
export function signedDays(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}
