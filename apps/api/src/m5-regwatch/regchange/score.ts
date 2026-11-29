/**
 * Classement de l'impact réglementaire (spec §3.5, lot M5-27) : score = portée + nature + urgence.
 * Niveau : ≥ 7 `critical` ; 5-6 `high` ; 3-4 `medium` ; 1-2 `low` ; 0 `none`.
 *
 * @packageDocumentation
 */
import type { M5DocKind, M5ImpactLevel } from '@biovigil/contracts/m5';
import { diffDays, type IsoDay } from '../common/dates.js';

/** Nature selon le type de document (§3.5). */
export function natureOf(docKind: M5DocKind): 1 | 2 | 3 {
  if (docKind === 'act' || docKind === 'regulation_final' || docKind === 'order') return 3;
  if (
    [
      'regulation_proposed',
      'guidance',
      'form',
      'fee',
      'service_standard',
      'policy',
      'price_framework',
      'list_update',
    ].includes(docKind)
  )
    return 2;
  return 1;
}

/** Urgence : +1 si l'entrée en vigueur ≤ 90 j ou la date limite de commentaires ≤ 30 j. */
export function urgencyOf(
  today: IsoDay,
  effectiveDate?: IsoDay | null,
  commentDeadline?: IsoDay | null,
): 0 | 1 {
  if (effectiveDate && diffDays(today, effectiveDate) >= 0 && diffDays(today, effectiveDate) <= 90)
    return 1;
  if (
    commentDeadline &&
    diffDays(today, commentDeadline) >= 0 &&
    diffDays(today, commentDeadline) <= 30
  )
    return 1;
  return 0;
}

/** Niveau d'impact d'un score. */
export function impactOf(score: number): M5ImpactLevel {
  if (score >= 7) return 'critical';
  if (score >= 5) return 'high';
  if (score >= 3) return 'medium';
  if (score >= 1) return 'low';
  return 'none';
}

/** Score décomposé. */
export function scoreItem(input: {
  scope: 0 | 1 | 2 | 3;
  docKind: M5DocKind;
  today: IsoDay;
  effectiveDate?: IsoDay | null;
  commentDeadline?: IsoDay | null;
}) {
  const nature = natureOf(input.docKind);
  const urgency = urgencyOf(input.today, input.effectiveDate, input.commentDeadline);
  const score = input.scope === 0 ? 0 : input.scope + nature + urgency;
  return { scope: input.scope, nature, urgency, score, impact: impactOf(score) };
}
