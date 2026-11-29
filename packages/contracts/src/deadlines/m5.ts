/**
 * Règles d'échéance de M5 (`M5_veille_homologations.md` §6, CR-M5-04 ; registre
 * `04_registres_transverses.md` §2, lignes 111 à 132).
 *
 * Chaque règle est construite par {@link m5Rule} à partir du **registre généré**
 * (`RULE_CODE_REGISTRY`) : code, module, statut, forme et base légale en proviennent ; seuls les
 * paramètres de la forme (§6), les rappels, l'escalade et la preuve sont donnés ici. Aucun report
 * de jour férié (`holidayPolicy: 'none'`) ; jours ouvrables comptés en jours civils tant que le
 * flag `deadlines.business_days.<RULE_CODE>` n'est pas approuvé.
 *
 * Deux familles (§6) : (A) obligations de Biomed — escalade `regulatory_affairs` puis `qa`
 * (+ `qp_rsd` pour le RSD) ; (B) horloges de norme de Santé Canada (`M5_HC_CLOCK_<code>`,
 * gabarit du registre) — informatives, sans escalade, construites par {@link m5HcClockRule} à
 * partir de `M5ServiceStandard` (une règle par code de norme, déclarée à l'activation de la
 * version de référence).
 *
 * Écarts (le registre prime) :
 * - `M5_RSD_IMPORT_PERMIT_EXPIRY` : « échéance = jour 0 » en `calendar_days` exige 0 jour, refusé
 *   par le schéma du socle (`days` > 0) ; la règle n'est **pas déclarée** ({@link M5_PENDING_RULES},
 *   demande `2026-11-28-m5-formes-echeance`) ;
 * - `M5_REGCHANGE_ASSESS` et `M5_ALERT_TRIAGE` : délai selon la gravité ; la règle porte la
 *   valeur la plus courte (prudente), les variantes sont dans {@link M5_RULE_VARIANTS}.
 *
 * @packageDocumentation
 */
import {
  defineDeadlineRule,
  type DeadlineComputation,
  type DeadlineEvidenceKind,
  type DeadlineReminderDef,
  type DeadlineRuleDef,
  type Recipient,
} from '../deadlines.js';
import type { HolidayCalendar } from '../enums.js';
import { findRegisteredRule } from '../registry/index.js';

/** Erreur de déclaration d'une règle M5 non conforme au registre. */
export class M5RuleRegistryError extends Error {
  constructor(code: string, problem: string) {
    super(`règle ${code} : ${problem}`);
    this.name = 'M5RuleRegistryError';
  }
}

/** Calendriers des règles en jours ouvrables (INT-09). */
export const M5_BUSINESS_DAY_CALENDARS: HolidayCalendar[] = ['CA_FED', 'QC'];

interface M5RuleSpec {
  computation: DeadlineComputation;
  evidenceKinds: DeadlineEvidenceKind[];
  reminders?: DeadlineReminderDef[];
  escalation?: { at: string; to: Recipient[] }[];
  taskType?: string;
}

/** Construit une règle de M5 à partir du registre généré (gabarits acceptés). */
export function m5Rule(code: string, spec: M5RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || (reg.code !== code && !reg.isPattern)) {
    throw new M5RuleRegistryError(code, 'absente du registre 04 §2');
  }
  if (reg.module !== 'm5') throw new M5RuleRegistryError(code, `appartient à ${reg.module}`);
  if (reg.status !== 'active') {
    throw new M5RuleRegistryError(code, `statut « ${reg.status} » au registre`);
  }
  if (reg.shape !== spec.computation.kind) {
    throw new M5RuleRegistryError(
      code,
      `forme « ${spec.computation.kind} », registre « ${reg.shape ?? 'aucune'} »`,
    );
  }
  const key = code.slice('M5_'.length).toLowerCase();
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm5',
    titleKey: `m5.deadlines.${key}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m5.deadlines.${key}.day0`,
    computation: spec.computation,
    holidayPolicy: 'none',
    ...(spec.computation.kind === 'business_days'
      ? { holidayCalendars: M5_BUSINESS_DAY_CALENDARS }
      : {}),
    ...(spec.reminders ? { reminders: spec.reminders } : {}),
    ...(spec.escalation ? { escalation: spec.escalation } : {}),
    evidenceKinds: spec.evidenceKinds,
    ...(spec.taskType ? { taskType: spec.taskType } : {}),
  });
}

const owner: Recipient = { owner: true };
const RA: Recipient = { role: 'regulatory_affairs' };
const QA: Recipient = { role: 'qa' };
const QP: Recipient = { role: 'qp_rsd' };

const days = (n: number): DeadlineComputation => ({ kind: 'calendar_days', days: n });
const before = (n: number): DeadlineComputation => ({
  kind: 'offset_before',
  amount: n,
  unit: 'calendar_days',
});
const annual = (day: number, month: number): DeadlineComputation => ({
  kind: 'anchor',
  anchor: 'fixed_annual',
  day,
  month,
});
const at = (offsets: number[], to: Recipient[] = [owner]): DeadlineReminderDef[] =>
  offsets.map((n) => ({ offset: n === 0 ? 'P0D' : `P-${n}D`, to }));

/** Escalade de la famille A : `regulatory_affairs` à l'échéance, puis `qa` (+ `qp_rsd` RSD). */
const familyA = (rsd = false) => [
  { at: 'P0D', to: rsd ? [RA, QP] : [RA] },
  { at: 'P1D', to: rsd ? [QA, QP] : [QA] },
];

const SUBMITTED: DeadlineEvidenceKind[] = ['submission_ack'];
const STATE: DeadlineEvidenceKind[] = ['entity_state'];
const SIGNED: DeadlineEvidenceKind[] = ['document_signed'];

/** Délais selon la gravité (§3.4, §3.5 ; internes). */
export const M5_REGCHANGE_ASSESS_DAYS = { critical: 2, high: 5, medium: 15 } as const;
/** Délais de tri d'une alerte selon la gravité. */
export const M5_ALERT_TRIAGE_DAYS = { critical: 1, high: 5, other: 10 } as const;
/** Ouverture de la tâche de renouvellement RSD : 180 j avant `expiresAt` (60 j avant l'échéance). */
export const M5_RSD_RENEWAL_TASK_DAYS_BEFORE_EXPIRY = 180;

/**
 * Règles d'échéance datées de M5 : 22 des 23 codes actifs du registre (le gabarit
 * `M5_HC_CLOCK_<code>` est instancié par {@link m5HcClockRule} ; `M5_RSD_IMPORT_PERMIT_EXPIRY`
 * est en attente, {@link M5_PENDING_RULES}).
 */
export const M5_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  m5Rule('M5_MARKET_NOTIFICATION_30D', {
    computation: days(30),
    reminders: at([10, 5, 2, 0]),
    escalation: [{ at: 'P0D', to: [RA, QA] }],
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_LABEL_SYNC_LICENSOR_30D', {
    computation: days(30),
    escalation: familyA(),
    evidenceKinds: SIGNED,
  }),
  /** Échéance = `expiresAt` − 120 j ; tâche ouverte à −180 j (rappel 60 j avant l'échéance). */
  m5Rule('M5_RSD_RENEWAL_PREP', {
    computation: before(120),
    reminders: [...at([60, 30, 10, 0]), ...at([30], [QP])],
    escalation: familyA(true),
    evidenceKinds: SUBMITTED,
    taskType: 'm5.rsd_renewal',
  }),
  /** Propriétaire unique : M5 (M4 ne la duplique pas). */
  m5Rule('M5_RSD_IMPORT_DECLARATION_15D', {
    computation: days(15),
    escalation: familyA(true),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_RSD_CESSATION_NOTICE_30D', {
    computation: before(30),
    reminders: at([15, 5], [owner, QP]),
    escalation: familyA(true),
    evidenceKinds: SUBMITTED,
  }),
  /** 30 j avant (valeur prudente, à confirmer : QO 10). */
  m5Rule('M5_RSD_NEW_PRODUCT_NOTICE', {
    computation: before(30),
    escalation: familyA(true),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_STERILE_ACTIVITY_NOTICE_60D', {
    computation: before(60),
    reminders: at([15, 5]),
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_OCS_INTENT_TO_REFUSE_10D', {
    computation: days(10),
    reminders: at([5, 2, 0], [owner, QP, QA]),
    escalation: familyA(true),
    evidenceKinds: SUBMITTED,
  }),
  /** 30 jours ouvrables, comptés en jours civils par défaut (flag de la règle). */
  m5Rule('M5_DEL_DEFICIENCY_RESPONSE', {
    computation: { kind: 'business_days', days: 30 },
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
  }),
  /** Ancre annuelle : 31 mars (jour 0 = 1er avril − 1) ; tâche ouverte le 1er février par M5. */
  m5Rule('M5_DEL_ANNUAL_REVIEW', {
    computation: annual(31, 3),
    reminders: at([30, 10]),
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
    taskType: 'm5.del_annual_review',
  }),
  /** Ancre annuelle : 15 août (prudent ; à confirmer, QO 10). */
  m5Rule('M5_ANNUAL_DRUG_NOTIFICATION', {
    computation: annual(15, 8),
    reminders: at([30, 10]),
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_RIGHT_TO_SELL_PAYMENT_30D', {
    computation: days(30),
    reminders: at([10, 2]),
    escalation: familyA(),
    evidenceKinds: ['manual_with_document'],
  }),
  /** 30 j avant l'expiration du statut ; le contrôle bloquant au dépôt est fait par M5. */
  m5Rule('M5_SME_STATUS_RENEWAL', {
    computation: before(30),
    reminders: at([60, 30]),
    escalation: familyA(),
    evidenceKinds: STATE,
  }),
  m5Rule('M5_RAMQ_STATS_H1', {
    computation: annual(1, 9),
    reminders: at([30, 10]),
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_RAMQ_STATS_H2', {
    computation: annual(1, 3),
    reminders: at([30, 10]),
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_RAMQ_GENERIC_ANNUAL_REPORT', {
    computation: annual(1, 3),
    reminders: at([30, 10]),
    escalation: familyA(),
    evidenceKinds: SUBMITTED,
  }),
  m5Rule('M5_REGCHANGE_COMMENT', {
    computation: before(7),
    reminders: at([5, 0]),
    escalation: familyA(),
    evidenceKinds: ['submission_ack', 'entity_state'],
  }),
  /** Valeur la plus courte (`critical`) tant que la variante n'est pas représentable. */
  m5Rule('M5_REGCHANGE_ASSESS', {
    computation: days(M5_REGCHANGE_ASSESS_DAYS.critical),
    reminders: at([0]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  /** Valeur la plus courte (`critical`) tant que la variante n'est pas représentable. */
  m5Rule('M5_ALERT_TRIAGE', {
    computation: days(M5_ALERT_TRIAGE_DAYS.critical),
    reminders: at([0]),
    evidenceKinds: STATE,
  }),
  /** Contrôle à l'ouverture d'un dépôt (fait de plus de 90 j : nouveau `SearchRecord`). */
  m5Rule('M5_FACT_REVALIDATION_90D', { computation: days(90), evidenceKinds: STATE }),
  m5Rule('M5_MONTHLY_REPORT', {
    computation: days(7),
    reminders: at([2, 0]),
    escalation: familyA(),
    evidenceKinds: SIGNED,
  }),
];

/** Règle de M5 par code. */
export function m5DeadlineRule(code: string): DeadlineRuleDef | undefined {
  return M5_DEADLINE_RULES.find((r) => r.code === code);
}

/** Format d'un code de norme de service dans `M5_HC_CLOCK_<code>` (ex. `HC_ADMIN_45`). */
export const M5_STANDARD_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/**
 * Horloge de norme de Santé Canada (famille B, gabarit `M5_HC_CLOCK_<code de norme>`) : jour 0 =
 * `acknowledgedAt` (ou dossier complet) + jours d'arrêt ; délai = `M5ServiceStandard.totalDays`.
 * Informative : rappel J-10 au responsable, aucune escalade ; le dépassement émet
 * `homologation.standard_clock.exceeded` (à J+1, par M5).
 */
export function m5HcClockRule(standardCode: string, totalDays: number): DeadlineRuleDef {
  if (!M5_STANDARD_CODE_PATTERN.test(standardCode)) {
    throw new M5RuleRegistryError(`M5_HC_CLOCK_${standardCode}`, 'code de norme invalide');
  }
  return m5Rule(`M5_HC_CLOCK_${standardCode}`, {
    computation: days(totalDays),
    reminders: at([10]),
    evidenceKinds: STATE,
  });
}

/** Règle du registre non déclarée faute de forme représentable (demande de contrat). */
export interface M5PendingRule {
  code: string;
  reason: string;
  contractRequest: string;
}

/** Règles actives du registre en attente d'une décision de contrat. */
export const M5_PENDING_RULES: readonly M5PendingRule[] = [
  {
    code: 'M5_RSD_IMPORT_PERMIT_EXPIRY',
    reason:
      '« échéance = jour 0 » en calendar_days : 0 jour refusé par le schéma du socle (days > 0)',
    contractRequest: 'docs/contract-requests/2026-11-28-m5-formes-echeance.md',
  },
];

/** Variantes de délai selon la gravité (la règle déclarée porte `declared`, la plus courte). */
export const M5_RULE_VARIANTS = [
  {
    rule: 'M5_REGCHANGE_ASSESS',
    attribute: 'impact',
    declared: M5_REGCHANGE_ASSESS_DAYS.critical,
    values: { ...M5_REGCHANGE_ASSESS_DAYS },
    unit: 'calendar_days',
  },
  {
    rule: 'M5_ALERT_TRIAGE',
    attribute: 'severity',
    declared: M5_ALERT_TRIAGE_DAYS.critical,
    values: { ...M5_ALERT_TRIAGE_DAYS },
    unit: 'calendar_days',
  },
] as const;
