/**
 * Erreurs typées du calcul des échéances. Elles héritent de `BiovigilError` (message = code,
 * aucune PII) et portent une `kind` discriminante pour les appelants.
 *
 * @packageDocumentation
 */
import { BiovigilError, type JsonValue } from '@biovigil/contracts';

/** Nature d'une erreur de calcul. */
export type DeadlineComputationErrorKind =
  | 'UnsupportedRuleShape'
  | 'Day0AtRequired'
  | 'DueAtRequired'
  | 'HolidayCalendarRequired'
  | 'InvalidDeadlineInput';

/** Erreur de calcul d'une échéance (code `VALIDATION`). */
export class DeadlineComputationError extends BiovigilError {
  constructor(
    readonly kind: DeadlineComputationErrorKind,
    i18nKey: string,
    details?: Record<string, JsonValue>,
  ) {
    super('VALIDATION', i18nKey, details);
  }
}

/**
 * La forme de calcul d'une règle ne peut pas être représentée fidèlement par le moteur
 * (ex. « fin de mois », QO-86). Le moteur refuse plutôt que d'inventer une sémantique.
 */
export class UnsupportedRuleShape extends DeadlineComputationError {
  constructor(details: { rule: string; shape: string; reason: string; question?: string }) {
    super('UnsupportedRuleShape', 'deadlines.errors.unsupported_rule_shape', {
      ...details,
    });
  }
}

/** Vrai si `value` est une {@link DeadlineComputationError} (éventuellement d'une `kind` donnée). */
export function isDeadlineComputationError(
  value: unknown,
  kind?: DeadlineComputationErrorKind,
): value is DeadlineComputationError {
  return value instanceof DeadlineComputationError && (kind === undefined || value.kind === kind);
}
