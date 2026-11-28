/**
 * Règles d'échéance de M1 (`M1_cas_individuels.md` §6 ; registre `04_registres_transverses.md`
 * §2, lignes 11 à 28).
 *
 * Les codes, le module, la forme de calcul et la base légale viennent du **registre généré**
 * (`registry/rule-codes.ts`) : {@link m1Rule} refuse un code absent du registre, d'un autre
 * module, non actif, ou dont la forme diffère. Seules les valeurs (nombre de jours, d'heures),
 * les rappels, l'escalade et la preuve sont fixés ici, selon le §6 de la spec.
 *
 * Calcul commun (§6, M0 §6.1) : jour 0 = date HE de `day0At` ; `calendar_days` = 23:59:59 HE du
 * jour 0 + N ; aucun report de fin de semaine ou de jour férié (`holidayPolicy: 'none'`, Q-07) ;
 * `business_days` comptés en jours civils tant que le flag `deadlines.business_days.<RULE_CODE>`
 * n'est pas approuvé. M1 marque lui-même l'échéance `met` (INT-03).
 *
 * Exclusions :
 * - `M1_HC_CASE_RETENTION_25Y` est une classe de conservation ({@link M1_RETENTION_CLASSES}),
 *   pas une règle du moteur (INT-10) ;
 * - `M1_HC_DOWNGRADE_STOP` n'est pas une échéance datée : c'est l'action qui ferme l'échéance
 *   d'origine au statut `waived` avec justification signée par `pv_head`
 *   ({@link M1_DEADLINE_ACTION_CODES} ; « action (pas de calcul) » au registre depuis M0-59b).
 *
 * @packageDocumentation
 */
import {
  defineDeadlineRule,
  type DeadlineComputation,
  type DeadlineReminderDef,
  type DeadlineRuleDef,
  type Recipient,
} from '../deadlines.js';
import type { RetentionClassDef } from '../manifest.js';
import { findRegisteredRule } from '../registry/index.js';

/** Erreur de déclaration d'une règle M1 non conforme au registre. */
export class M1RuleRegistryError extends Error {
  constructor(code: string, problem: string) {
    super(`règle ${code} : ${problem}`);
    this.name = 'M1RuleRegistryError';
  }
}

type M1RuleSpec = Pick<DeadlineRuleDef, 'computation' | 'evidenceKinds'> &
  Partial<Pick<DeadlineRuleDef, 'reminders' | 'escalation' | 'taskType' | 'holidayCalendars'>>;

const keyOf = (code: string) => code.slice('M1_'.length).toLowerCase();

/**
 * Déclare une règle de M1 à partir du registre : code, module, forme et base légale contrôlés
 * contre `RULE_CODE_REGISTRY`.
 */
export function m1Rule(code: string, spec: M1RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code) throw new M1RuleRegistryError(code, 'absente du registre 04 §2');
  if (reg.module !== 'm1') throw new M1RuleRegistryError(code, `appartient à ${reg.module}`);
  if (reg.status !== 'active') {
    throw new M1RuleRegistryError(code, `statut « ${reg.status} » au registre`);
  }
  if (reg.shape !== spec.computation.kind) {
    throw new M1RuleRegistryError(
      code,
      `forme « ${spec.computation.kind} », registre « ${reg.shape ?? 'aucune'} »`,
    );
  }
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm1',
    titleKey: `m1.deadlines.${keyOf(code)}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m1.deadlines.${keyOf(code)}.day0`,
    holidayPolicy: 'none',
    ...spec,
  });
}

const owner: Recipient = { owner: true };
const pvHead: Recipient = { role: 'pv_head' };
const qa: Recipient = { role: 'qa' };
const qpRsd: Recipient = { role: 'qp_rsd' };

const days = (n: number): DeadlineComputation => ({ kind: 'calendar_days', days: n });
const businessDays = (n: number): DeadlineComputation => ({ kind: 'business_days', days: n });
const at = (offset: string, ...to: Recipient[]): DeadlineReminderDef => ({ offset, to });

/** Rappels J-5, J-2, J0 et escalade (J-2 : pv_head ; J0 : pv_head + qa) des règles de 15 jours. */
const HC_15D: Pick<DeadlineRuleDef, 'reminders' | 'escalation'> = {
  reminders: [at('P-5D', owner), at('P-2D', owner), at('P0D', owner)],
  escalation: [
    { at: 'P-2D', to: [pvHead] },
    { at: 'P0D', to: [pvHead, qa] },
  ],
};

/** Délai prudent par défaut d'un échange sortant grave avec un concédant (Q-08). */
export const M1_DEFAULT_PARTNER_OUTBOUND_SERIOUS_DAYS = 2;
/** Délai par défaut d'un échange sortant non grave (Q-08). */
export const M1_DEFAULT_PARTNER_OUTBOUND_NONSERIOUS_DAYS = 30;
/**
 * Délai prudent par défaut attendu d'un partenaire pour un cas entrant (indicateur seulement) :
 * le plus court des délais d'entente connus (Q-08).
 */
export const M1_DEFAULT_PARTNER_INBOUND_DAYS = 2;
/** Jalons des tentatives de suivi, en jours depuis le jour 0 (1re demande, relances). */
export const M1_FOLLOWUP_ATTEMPT_DAYS = [3, 14, 28] as const;
/** Jalons internes d'un cas de 15 jours (triage, revue médicale, prêt à soumettre). */
export const M1_INTERNAL_MILESTONE_DAYS = {
  triage: 1,
  medicalReview: 10,
  readyToSubmit: 13,
} as const;

/**
 * Règles d'échéance datées de M1 : les 17 lignes actives du registre, moins l'action
 * `M1_HC_DOWNGRADE_STOP` (16 règles).
 */
export const M1_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  // Déclarations à Santé Canada (REQ-M1-002, 003, 005, 011, 025, 014)
  m1Rule('M1_HC_SERIOUS_DOMESTIC_ADR_15D', {
    computation: days(15),
    ...HC_15D,
    evidenceKinds: ['submission_ack'],
  }),
  m1Rule('M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D', {
    computation: days(15),
    ...HC_15D,
    evidenceKinds: ['submission_ack'],
  }),
  m1Rule('M1_HC_DOMESTIC_UNUSUAL_LOE_15D', {
    computation: days(15),
    ...HC_15D,
    evidenceKinds: ['submission_ack'],
  }),
  m1Rule('M1_HC_SIGNIFICANT_FOLLOWUP_15D', {
    computation: days(15),
    ...HC_15D,
    evidenceKinds: ['submission_ack'],
  }),
  // Annulation et amendement (cibles internes ; REQ-M1-015, 016, 040)
  m1Rule('M1_HC_NULLIFICATION_INTERNAL_15D', {
    computation: days(15),
    reminders: [at('P-2D', owner)],
    evidenceKinds: ['submission_ack'],
  }),
  m1Rule('M1_HC_AMENDMENT_INTERNAL_30D', {
    computation: days(30),
    reminders: [at('P-5D', owner)],
    evidenceKinds: ['submission_ack'],
  }),
  // Accusés de réception (REQ-M1-039)
  m1Rule('M1_HC_ACK_EXPECTED_2BD', {
    computation: businessDays(2),
    escalation: [{ at: 'P0D', to: [pvHead] }],
    evidenceKinds: ['submission_ack'],
    taskType: 'm1.ack_missing',
  }),
  /**
   * Nouvel envoi après un ACK AE/AR/CR : 1 jour ouvrable **et** au plus tard l'échéance
   * réglementaire d'origine (planification avec `ScheduleInput.notAfter` = `dueAt` d'origine,
   * contrats 0.2.0). Notification immédiate de `pv_head` à la planification (tâche critique).
   */
  m1Rule('M1_HC_ACK_REJECT_RESUBMIT_1BD', {
    computation: businessDays(1),
    reminders: [at('P0D', pvHead)],
    escalation: [{ at: 'P0D', to: [pvHead] }],
    evidenceKinds: ['submission_ack'],
    taskType: 'm1.ack_rejection_correction',
  }),
  // Partenaires et concédants (REQ-M1-005, 017)
  m1Rule('M1_PARTNER_OUTBOUND_SERIOUS', {
    computation: days(M1_DEFAULT_PARTNER_OUTBOUND_SERIOUS_DAYS),
    reminders: [at('P0D', owner)],
    evidenceKinds: ['entity_state'],
  }),
  m1Rule('M1_PARTNER_OUTBOUND_NONSERIOUS', {
    computation: days(M1_DEFAULT_PARTNER_OUTBOUND_NONSERIOUS_DAYS),
    reminders: [at('P-5D', owner)],
    evidenceKinds: ['entity_state'],
  }),
  /** Indicateur seulement (retard du partenaire) : aucun rappel. */
  m1Rule('M1_PARTNER_INBOUND_TIMELINESS', {
    computation: days(M1_DEFAULT_PARTNER_INBOUND_DAYS),
    reminders: [],
    evidenceKinds: ['entity_state'],
  }),
  /** Mensuelle par défaut (`reconciliationFrequency`) : 1 mois (registre 04 §2, M0-59b). */
  m1Rule('M1_PARTNER_RECONCILIATION', {
    computation: { kind: 'months', months: 1 },
    reminders: [at('P-5D', owner)],
    evidenceKinds: ['document_signed'],
  }),
  // Suivis (REQ-M1-014, 026)
  /** 1re demande à J+3 ; les relances (J+14, J+28) sont planifiées par demande de suivi. */
  m1Rule('M1_INT_FOLLOWUP_ATTEMPTS', {
    computation: days(M1_FOLLOWUP_ATTEMPT_DAYS[0]),
    reminders: [at('P0D', owner)],
    evidenceKinds: ['entity_state'],
  }),
  /** Jour 0 fourni = date prévue d'accouchement ; échéance = J + 30. */
  m1Rule('M1_INT_PREGNANCY_OUTCOME', {
    computation: days(30),
    reminders: [at('P-5D', owner)],
    evidenceKinds: ['entity_state'],
  }),
  /**
   * Alerte RSD vers M4 : événement immédiat, accusé de M4 attendu dans les 4 h (heures
   * ouvrables à confirmer : comptées en heures civiles, valeur prudente).
   */
  m1Rule('M1_RSD_ALERT_TO_M4', {
    computation: { kind: 'hours', hours: 4 },
    reminders: [{ atFraction: 0.5, to: [qpRsd] }],
    escalation: [{ at: 'PT0H', to: [qpRsd, pvHead] }],
    evidenceKinds: ['entity_state'],
  }),
  // MedDRA (REQ-M1-020)
  m1Rule('M1_MEDDRA_UPVERSION', {
    computation: days(60),
    reminders: [at('P-15D', pvHead)],
    evidenceKinds: ['document_signed'],
  }),
];

/** Codes du registre M1 qui désignent une action et non une échéance datée. */
export const M1_DEADLINE_ACTION_CODES = ['M1_HC_DOWNGRADE_STOP'] as const;

/** Classes de conservation de M1 (INT-10 ; M0 P5). */
export const M1_RETENTION_CLASSES: readonly RetentionClassDef[] = [
  {
    code: 'M1_HC_CASE_RETENTION_25Y',
    version: 1,
    titleKey: 'm1.retention.hc_case_25y.title',
    legalBasis: findRegisteredRule('M1_HC_CASE_RETENTION_25Y')?.legalBasis ?? 'RAD C.01.020',
    trigger: 'created',
    durationYears: 25,
    /** Purge interdite par défaut : revue (rappel à M7) avant toute destruction. */
    endAction: 'review',
  },
];

/** Règle de M1 par code. */
export function m1DeadlineRule(code: string): DeadlineRuleDef | undefined {
  return M1_DEADLINE_RULES.find((r) => r.code === code);
}
