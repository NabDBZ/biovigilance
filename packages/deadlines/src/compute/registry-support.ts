/**
 * Règles du registre (`04_registres_transverses.md` §2) dont la forme ne peut pas être
 * représentée fidèlement par une {@link DeadlineComputation} du contrat. Le moteur les refuse
 * ({@link UnsupportedRuleShape}) au lieu d'inventer une sémantique (`CLAUDE.md` §7).
 *
 * Depuis `@biovigil/contracts` 0.2.0, la liste est vide : `M4_RSD_MONTH_END_COUNT` (QO-86) se
 * déclare avec `anchor.atLocalTime` (1er du mois suivant, 08:00 HE).
 *
 * @packageDocumentation
 */
import {
  DEADLINE_COMPUTATION_KINDS,
  type DeadlineComputation,
  type RuleRegistryEntry,
} from '@biovigil/contracts';

/** Motif du refus d'une règle du registre. */
export interface UnsupportedRegistryRule {
  /** Forme annoncée au registre. */
  shape: string;
  reason: string;
  /** Question ouverte (`annexes/QUESTIONS_OUVERTES.md`). */
  question: string;
}

/** Règles du registre refusées par le moteur (par `RULE_CODE`). */
export const UNSUPPORTED_REGISTRY_RULES: Readonly<Record<string, UnsupportedRegistryRule>> = {};

/** Résultat de l'examen d'une entrée du registre. */
export type RegistryShapeSupport =
  | { status: 'supported'; shape: DeadlineComputation['kind'] }
  | { status: 'not_scheduled'; reason: 'retired' | 'barrier' | 'retention_class' | 'action' }
  | { status: 'unsupported'; detail: UnsupportedRegistryRule };

/** Indique si le moteur sait calculer l'entrée du registre. */
export function registryShapeSupport(
  entry: RuleRegistryEntry,
  unsupportedRules: Readonly<Record<string, UnsupportedRegistryRule>> = UNSUPPORTED_REGISTRY_RULES,
): RegistryShapeSupport {
  if (entry.status !== 'active') return { status: 'not_scheduled', reason: entry.status };
  const known = unsupportedRules[entry.code];
  if (known) return { status: 'unsupported', detail: known };
  if (entry.shape === null || !DEADLINE_COMPUTATION_KINDS.includes(entry.shape)) {
    return {
      status: 'unsupported',
      detail: {
        shape: entry.computation,
        reason: 'forme de calcul absente ou inconnue au registre',
        question: 'QO-86',
      },
    };
  }
  return { status: 'supported', shape: entry.shape };
}
