import { Badge, type BadgeTone } from './badge.js';

/**
 * États génériques d'un dossier (cas, rapport, rappel, soumission…) pour le suivi de progression.
 * Chaque module associe ses propres états à l'un de ceux-ci pour l'affichage.
 */
export const DOSSIER_STATUSES = [
  'draft',
  'in_progress',
  'in_review',
  'approved',
  'signed',
  'submitted',
  'acknowledged',
  'closed',
  'cancelled',
  'overdue',
] as const;

export type DossierStatus = (typeof DOSSIER_STATUSES)[number];

export const STATUS_TONES: Record<DossierStatus, BadgeTone> = {
  draft: 'neutral',
  in_progress: 'info',
  in_review: 'warning',
  approved: 'success',
  signed: 'success',
  submitted: 'info',
  acknowledged: 'success',
  closed: 'neutral',
  cancelled: 'neutral',
  overdue: 'danger',
};

export interface StatusBadgeProps {
  status: DossierStatus;
  /** Libellé traduit de l'état (ex. `t('core.status.in_review')`). */
  label: string;
  className?: string;
}

/** Badge d'état : le libellé textuel porte le sens, la couleur ne fait que le renforcer. */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  return (
    <Badge tone={STATUS_TONES[status]} data-status={status} className={className}>
      {label}
    </Badge>
  );
}
