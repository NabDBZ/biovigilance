'use client';

/** État d'un cas en étiquette : libellé + icône + couleur (jamais la couleur seule). */
import { Badge, type BadgeTone } from '@biovigil/ui';
import { useM1T } from './common';

const STATUS_TONE: Record<string, BadgeTone> = {
  data_entry: 'neutral',
  coding: 'info',
  triage: 'info',
  medical_review: 'warning',
  approval: 'warning',
  submission_pending: 'warning',
  submitted: 'info',
  submission_rejected: 'danger',
  acknowledged: 'success',
  closed_pending_followup: 'neutral',
  nullification_pending: 'warning',
  nullified: 'neutral',
  closed: 'success',
};

export function CaseStatusBadge({ status }: { status: string }) {
  const t = useM1T('m1');
  return (
    <Badge tone={STATUS_TONE[status] ?? 'neutral'} icon data-status={status}>
      {t(`statuses.${status}`)}
    </Badge>
  );
}

/** Gravité : « Grave » signalé par l'icône d'alerte et le ton d'attention. */
export function SeriousnessBadge({ serious }: { serious: boolean }) {
  const t = useM1T('m1');
  return (
    <Badge tone={serious ? 'warning' : 'neutral'} icon={serious}>
      {t(serious ? 'cases.serious' : 'cases.nonSerious')}
    </Badge>
  );
}
