/**
 * Règles du registre (`04_registres_transverses.md` §2) dont la forme ne peut pas être
 * représentée fidèlement par une {@link DeadlineComputation} du contrat 0.1.0. Le moteur les
 * refuse ({@link UnsupportedRuleShape}) au lieu d'inventer une sémantique (`CLAUDE.md` §7).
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
export const UNSUPPORTED_REGISTRY_RULES: Readonly<Record<string, UnsupportedRegistryRule>> = {
  M4_RSD_MONTH_END_COUNT: {
    shape: 'anchor (fin de mois)',
    reason:
      'jour 0 = dernier jour du mois à 00:00 ; échéance « avant la première transaction du mois ' +
      'suivant (défaut : 1er jour, 08:00) » : ni `day_of_next_month` (fin de journée 23:59:59) ' +
      'ni `fixed_annual` ne représentent une échéance à heure fixe en début de mois',
    question: 'QO-86',
  },
};

/** Résultat de l'examen d'une entrée du registre. */
export type RegistryShapeSupport =
  | { status: 'supported'; shape: DeadlineComputation['kind'] }
  | { status: 'not_scheduled'; reason: 'retired' | 'barrier' | 'retention_class' }
  | { status: 'unsupported'; detail: UnsupportedRegistryRule };

/** Indique si le moteur sait calculer l'entrée du registre. */
export function registryShapeSupport(entry: RuleRegistryEntry): RegistryShapeSupport {
  if (entry.status !== 'active') return { status: 'not_scheduled', reason: entry.status };
  const known = UNSUPPORTED_REGISTRY_RULES[entry.code];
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
