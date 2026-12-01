/**
 * Instantané figé d'une échéance (`deadlines.rule_snapshot`, M0 §6.1 « Déclaration ») : la
 * définition de la règle en vigueur au calcul, les entrées, les flags lus et le **plan** calculé
 * (rappels et escalades). Le travailleur planifié exécute ce plan ; une nouvelle version de la
 * règle ne modifie jamais une échéance déjà calculée.
 *
 * @packageDocumentation
 */
import type { DeadlineRuleDef, IsoInstant, Recipient } from '@biovigil/contracts';
import type { DeadlineComputationDetail } from '../compute/compute.js';

/** Version du format de l'instantané. */
export const RULE_SNAPSHOT_FORMAT = 1;

/** Instantané stocké dans `rule_snapshot`. */
export interface RuleSnapshot {
  format: typeof RULE_SNAPSHOT_FORMAT;
  rule: DeadlineRuleDef;
  input: { day0At?: IsoInstant; dueAt?: IsoInstant; notAfter?: IsoInstant };
  flags: { businessDays: boolean; holidayExtension: boolean };
  computedAt: IsoInstant;
  plan: {
    rawDueAt: IsoInstant;
    startAt: IsoInstant | null;
    countedAs: DeadlineComputationDetail['countedAs'];
    holidayExtended: boolean;
    overdueAtPlanning: boolean;
    cappedByNotAfter: boolean;
    reminders: { label: string; at: IsoInstant; to: Recipient[] }[];
    escalations: {
      level: number;
      label: string;
      at: IsoInstant;
      to: Recipient[];
      recipientsSetting?: string;
    }[];
  };
}

/** Construit l'instantané d'un calcul. */
export function buildSnapshot(
  rule: DeadlineRuleDef,
  detail: DeadlineComputationDetail,
  input: RuleSnapshot['input'],
  flags: RuleSnapshot['flags'],
  computedAt: Date,
): RuleSnapshot {
  return {
    format: RULE_SNAPSHOT_FORMAT,
    rule,
    input,
    flags,
    computedAt: computedAt.toISOString(),
    plan: {
      rawDueAt: detail.rawDueAt,
      startAt: detail.startAt,
      countedAs: detail.countedAs,
      holidayExtended: detail.holidayExtended,
      overdueAtPlanning: detail.overdueAtPlanning,
      cappedByNotAfter: detail.cappedByNotAfter,
      reminders: detail.reminders.map((r) => ({ label: r.label, at: r.at, to: r.to })),
      escalations: detail.escalations.map((e) => ({
        level: e.level,
        label: e.label,
        at: e.at,
        to: e.to,
        ...(e.recipientsSetting ? { recipientsSetting: e.recipientsSetting } : {}),
      })),
    },
  };
}

/** Lit un instantané stocké (les champs inconnus sont ignorés). */
export function readSnapshot(value: unknown): RuleSnapshot {
  const s = value as RuleSnapshot;
  if (!s || s.format !== RULE_SNAPSHOT_FORMAT || !s.rule || !s.plan) {
    throw new Error('rule_snapshot illisible');
  }
  return s;
}
