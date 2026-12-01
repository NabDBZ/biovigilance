import {
  AlarmClock,
  Archive,
  Ban,
  CircleCheck,
  CircleDashed,
  Eye,
  MailCheck,
  PencilLine,
  Send,
  Signature,
  type LucideIcon,
} from 'lucide-react';
import { ICON_PROPS } from '../lib/tones.js';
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

/** Icône propre à chaque état (forme distincte, en plus de la couleur et du texte). */
export const STATUS_ICONS: Record<DossierStatus, LucideIcon> = {
  draft: PencilLine,
  in_progress: CircleDashed,
  in_review: Eye,
  approved: CircleCheck,
  signed: Signature,
  submitted: Send,
  acknowledged: MailCheck,
  closed: Archive,
  cancelled: Ban,
  overdue: AlarmClock,
};

export interface StatusBadgeProps {
  status: DossierStatus;
  /** Libellé traduit de l'état (ex. `t('core.status.in_review')`). */
  label: string;
  className?: string;
}

/** Badge d'état : le libellé textuel porte le sens ; icône et couleur le renforcent. */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const Icon = STATUS_ICONS[status];
  return (
    <Badge
      tone={STATUS_TONES[status]}
      data-status={status}
      className={className}
      icon={<Icon {...ICON_PROPS} className="size-4 shrink-0" />}
    >
      {label}
    </Badge>
  );
}
