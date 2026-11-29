/**
 * Instant de respect d'une échéance (`markMet`, INT-03) — fonctions pures partagées par
 * `PrismaDeadlineService` et le simulacre de `@biovigil/testing`.
 *
 * - `metAt` = instant **de la preuve** (réception officielle par Santé Canada,
 *   `hcOfficialReceiptAt`, ou envoi prouvé) ; défaut : instant de l'appel.
 * - Refusé s'il est futur (tolérance d'horloge {@link MET_AT_FUTURE_TOLERANCE_MS}) ou antérieur
 *   au jour 0 : `day0At` s'il est connu (règles en heures), sinon 00:00 HE du jour 0. Exception :
 *   forme `offset_before`, dont le « jour 0 » est la date cible et l'échéance la précède.
 * - `lateByMinutes` est calculé sur `metAt` (minutes entamées, arrondi au-dessus).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type DeadlineComputationKind,
  type IsoDate,
  type IsoInstant,
  type UUID,
} from '@biovigil/contracts';
import { parseIsoDate, startOfTorontoDay } from './time.js';

/** Tolérance d'horloge acceptée pour un `metAt` à peine futur (décalage entre serveurs). */
export const MET_AT_FUTURE_TOLERANCE_MS = 60_000;

/** Échéance dont on vérifie l'instant de respect. */
export interface MetAtTarget {
  id: UUID | string;
  day0: IsoDate;
  day0At?: IsoInstant | Date | null;
  dueAt: IsoInstant | Date;
  /** Forme de calcul de la règle (`offset_before` : pas de borne au jour 0). */
  computationKind?: DeadlineComputationKind;
}

/** Instant le plus ancien admis pour `metAt` : `day0At`, sinon 00:00 HE du jour 0. */
export function earliestMetAt(target: Pick<MetAtTarget, 'day0' | 'day0At'>): number {
  if (target.day0At) return new Date(target.day0At).getTime();
  const d = parseIsoDate(target.day0);
  if (!d) throw new BiovigilError('VALIDATION', 'errors.deadlines.invalid_input');
  return startOfTorontoDay(d);
}

/**
 * Résout l'instant de respect : `metAt` fourni (contrôlé) ou `now`.
 *
 * @throws BiovigilError `VALIDATION` (`errors.deadlines.met_at_future`,
 *   `errors.deadlines.met_at_before_day0`)
 */
export function resolveMetAt(target: MetAtTarget, metAt: IsoInstant | undefined, now: Date): Date {
  const at = metAt === undefined ? now : new Date(metAt);
  const ms = at.getTime();
  if (Number.isNaN(ms)) {
    throw new BiovigilError('VALIDATION', 'errors.deadlines.invalid_evidence', {
      issues: ['metAt:invalid_string'],
    });
  }
  if (ms > now.getTime() + MET_AT_FUTURE_TOLERANCE_MS) {
    throw new BiovigilError('VALIDATION', 'errors.deadlines.met_at_future', {
      deadlineId: String(target.id),
    });
  }
  if (target.computationKind !== 'offset_before' && ms < earliestMetAt(target)) {
    throw new BiovigilError('VALIDATION', 'errors.deadlines.met_at_before_day0', {
      deadlineId: String(target.id),
      day0: target.day0,
    });
  }
  return at;
}

/** Minutes de retard (minutes entamées, arrondi au-dessus), ou `null` à temps. */
export function lateMinutes(dueAt: Date, at: Date): number | null {
  const ms = at.getTime() - dueAt.getTime();
  return ms > 0 ? Math.ceil(ms / 60_000) : null;
}
