/**
 * Règles d'échéance de M7 (`M7_qualite_validation.md` §6 ; registre
 * `04_registres_transverses.md` §2, lignes 144 à 165 ; INT-16 : revues périodiques propriété de
 * M7).
 *
 * Chaque règle est construite par {@link m7Rule} à partir du **registre généré**
 * (`RULE_CODE_REGISTRY`) : code, module, statut, forme et base légale en proviennent ; seuls les
 * paramètres de la forme (§6), les rappels, l'escalade et la preuve sont donnés ici. Délais
 * « interne » : choix prudents de Biomed (QO 4). Aucun report de jour férié.
 *
 * Hors moteur :
 * - barrières non datées `M7_RELEASE_GATE`, `M7_EFVP_BEFORE_GO_LIVE` ({@link M7_BARRIERS}) :
 *   contrôlées par `GET /releases/{id}/gate` (le pipeline refuse le déploiement) ;
 * - `M7_INCIDENT_REGISTER_RETENTION`, `M7_QUALITY_RECORDS_INDEFINITE` : classes de conservation
 *   ({@link M7_RETENTION_CLASSES}) ;
 * - `M7_SOP_REVIEW` : retirée (C-03, INT-16) ; revue des PNF par `CORE_DOC_PERIODIC_REVIEW`.
 *
 * Écarts (le registre prime) :
 * - `M7_NEW_HIRE_TRAINING` : « avant la première action dans la fonction » en `calendar_days`,
 *   sans nombre de jours au registre ni dans la spec : **non déclarée**
 *   ({@link M7_PENDING_RULES}, demande `2026-11-28-m7-formes-echeance`) ;
 * - délais par classe de risque (365/730 j, 30/90 j) : la règle porte la valeur la plus courte ;
 *   `M7_CAPA_PLAN` porte la valeur par défaut (30 j), la variante « risque 1 GVP » (5 j) est
 *   dans {@link M7_RULE_VARIANTS}.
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
import type { RetentionClassDef } from '../manifest.js';
import { findRegisteredRule } from '../registry/index.js';

/** Erreur de déclaration d'une règle M7 non conforme au registre. */
export class M7RuleRegistryError extends Error {
  constructor(code: string, problem: string) {
    super(`règle ${code} : ${problem}`);
    this.name = 'M7RuleRegistryError';
  }
}

/** Calendriers des règles en jours ouvrables (INT-09). */
export const M7_BUSINESS_DAY_CALENDARS: HolidayCalendar[] = ['CA_FED', 'QC'];

interface M7RuleSpec {
  computation: DeadlineComputation;
  evidenceKinds: DeadlineEvidenceKind[];
  reminders?: DeadlineReminderDef[];
  escalation?: { at: string; to: Recipient[] }[];
  taskType?: string;
}

/** Construit une règle de M7 à partir du registre généré. */
export function m7Rule(code: string, spec: M7RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code) throw new M7RuleRegistryError(code, 'absente du registre 04 §2');
  if (reg.module !== 'm7') throw new M7RuleRegistryError(code, `appartient à ${reg.module}`);
  if (reg.status !== 'active') {
    throw new M7RuleRegistryError(code, `statut « ${reg.status} » au registre`);
  }
  if (reg.shape !== spec.computation.kind) {
    throw new M7RuleRegistryError(
      code,
      `forme « ${spec.computation.kind} », registre « ${reg.shape ?? 'aucune'} »`,
    );
  }
  const key = code.slice('M7_'.length).toLowerCase();
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm7',
    titleKey: `m7.deadlines.${key}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m7.deadlines.${key}.day0`,
    computation: spec.computation,
    holidayPolicy: 'none',
    ...(spec.computation.kind === 'business_days'
      ? { holidayCalendars: M7_BUSINESS_DAY_CALENDARS }
      : {}),
    ...(spec.reminders ? { reminders: spec.reminders } : {}),
    ...(spec.escalation ? { escalation: spec.escalation } : {}),
    evidenceKinds: spec.evidenceKinds,
    ...(spec.taskType ? { taskType: spec.taskType } : {}),
  });
}

const owner: Recipient = { owner: true };
const QA: Recipient = { role: 'qa' };
const PV_HEAD: Recipient = { role: 'pv_head' };
const ADMIN: Recipient = { role: 'admin_system' };
const PRIVACY: Recipient = { role: 'privacy_officer' };

const days = (n: number): DeadlineComputation => ({ kind: 'calendar_days', days: n });
const hours = (n: number): DeadlineComputation => ({ kind: 'hours', hours: n });
const months = (n: number): DeadlineComputation => ({ kind: 'months', months: n });
const before = (offsets: number[], to: Recipient[] = [owner]): DeadlineReminderDef[] =>
  offsets.map((n) => ({ offset: n === 0 ? 'P0D' : `P-${n}D`, to }));
const afterHours = (offsets: number[], to: Recipient[] = [owner]): DeadlineReminderDef[] =>
  offsets.map((n) => ({ afterDay0: `PT${n}H`, to }));

const STATE: DeadlineEvidenceKind[] = ['entity_state'];
const SIGNED: DeadlineEvidenceKind[] = ['document_signed'];

/** Revue périodique par classe de risque (interne ; Annex 11 §11). */
export const M7_PERIODIC_REVIEW_DAYS = { high: 365, medium: 730 } as const;
/** Revue de la piste d'audit par classe de risque (interne ; PI 041-1 §9.8). */
export const M7_AUDIT_TRAIL_REVIEW_DAYS = { high: 30, other: 90 } as const;
/** Revue d'un fournisseur par classe de risque (interne). */
export const M7_SUPPLIER_REVIEW_DAYS = { high: 365, other: 730 } as const;
/** Plan de CAPA : 30 j ; 5 j si risque 1 GVP (interne). */
export const M7_CAPA_PLAN_DAYS = { default: 30, gvpRisk1: 5 } as const;
/** Réponse à l'avis de fin d'inspection sans délai dans la lettre : 15 j (prudent, interne). */
export const M7_INSPECTION_RESPONSE_DEFAULT_DAYS = 15;
/** Demande d'un inspecteur : au plus 72 h (REQ-M7-033). */
export const M7_INSPECTOR_REQUEST_HOURS = 72;

/**
 * Règles d'échéance datées de M7 : 17 des 18 lignes actives du registre (`M7_NEW_HIRE_TRAINING`
 * en attente).
 */
export const M7_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  m7Rule('M7_PERIODIC_REVIEW', {
    computation: days(M7_PERIODIC_REVIEW_DAYS.high),
    reminders: before([60, 30, 5, 0]),
    escalation: [
      { at: 'P0D', to: [QA] },
      { at: 'P1D', to: [PV_HEAD] },
    ],
    evidenceKinds: SIGNED,
  }),
  /** Échéance = date d'effet de la version de PNF (`dueAt` fourni) ; option : blocage de la fonction. */
  m7Rule('M7_TRAINING_BEFORE_EFFECTIVE', {
    computation: { kind: 'explicit' },
    reminders: before([10, 5, 2]),
    escalation: [
      { at: 'P0D', to: [owner] },
      { at: 'P1D', to: [QA] },
    ],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_DEVIATION_INVESTIGATION', {
    computation: days(30),
    reminders: before([10, 2]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_CAPA_PLAN', {
    computation: days(M7_CAPA_PLAN_DAYS.default),
    reminders: before([5, 2]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_CAPA_EFFECTIVENESS', {
    computation: days(90),
    reminders: before([10]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_EMERGENCY_CHANGE_RETRO', {
    computation: { kind: 'business_days', days: 2 },
    reminders: [{ afterDay0: 'P1D', to: [owner] }],
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_AUDIT_TRAIL_REVIEW', {
    computation: days(M7_AUDIT_TRAIL_REVIEW_DAYS.high),
    reminders: before([5]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: STATE,
  }),
  m7Rule('M7_ACCESS_REVIEW', {
    computation: days(90),
    reminders: before([10]),
    escalation: [
      { at: 'P0D', to: [ADMIN] },
      { at: 'P1D', to: [QA] },
    ],
    evidenceKinds: STATE,
  }),
  /** Règle unique de restauration (reprend `CORE_BACKUP_RESTORE_TEST`, INT-16). */
  m7Rule('M7_RESTORE_TEST', {
    computation: days(90),
    reminders: before([14]),
    escalation: [
      { at: 'P0D', to: [ADMIN] },
      { at: 'P1D', to: [QA] },
    ],
    evidenceKinds: STATE,
  }),
  m7Rule('M7_CONTINUITY_TEST', {
    computation: days(365),
    reminders: before([30]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_SUPPLIER_REVIEW', {
    computation: days(M7_SUPPLIER_REVIEW_DAYS.high),
    reminders: before([30]),
    escalation: [{ at: 'P0D', to: [QA] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_PV_AGREEMENT_REVIEW', {
    computation: months(24),
    reminders: before([60], [PV_HEAD]),
    evidenceKinds: SIGNED,
  }),
  /** Cible même jour (interne) ; rappels à +4 h et +24 h. */
  m7Rule('M7_INSPECTOR_REQUEST', {
    computation: hours(M7_INSPECTOR_REQUEST_HOURS),
    reminders: afterHours([4, 24]),
    escalation: [{ at: 'PT-48H', to: [PV_HEAD] }],
    evidenceKinds: STATE,
  }),
  /** Délai de la lettre (`dueAt`) ; à défaut, `dueAt` = réception + 15 j (prudent). */
  m7Rule('M7_INSPECTION_RESPONSE', {
    computation: { kind: 'explicit' },
    reminders: before([7, 3]),
    escalation: [{ at: 'P0D', to: [PV_HEAD] }],
    evidenceKinds: ['submission_ack'],
  }),
  m7Rule('M7_PRIVACY_INCIDENT_ASSESS', {
    computation: hours(72),
    reminders: afterHours([24, 48], [PRIVACY]),
    escalation: [{ at: 'P0D', to: [PRIVACY] }],
    evidenceKinds: SIGNED,
  }),
  m7Rule('M7_PRIVACY_NOTICE', {
    computation: hours(72),
    reminders: afterHours([24], [PRIVACY]),
    escalation: [{ at: 'P0D', to: [PRIVACY] }],
    evidenceKinds: ['submission_ack', 'manual_with_document'],
  }),
  m7Rule('M7_EFVP_REVIEW', {
    computation: months(24),
    reminders: before([30], [PRIVACY]),
    evidenceKinds: SIGNED,
  }),
];

/** Règle de M7 par code. */
export function m7DeadlineRule(code: string): DeadlineRuleDef | undefined {
  return M7_DEADLINE_RULES.find((r) => r.code === code);
}

/** Barrière non datée du registre (statut `barrier`) et son contrôle. */
export interface M7BarrierDef {
  code: string;
  /** Raison renvoyée par `GET /releases/{id}/gate` quand la barrière bloque. */
  gateReason: string;
}

/** Barrières de mise en production (04 §2 : statut `barrier`). */
export const M7_BARRIERS: readonly M7BarrierDef[] = [
  { code: 'M7_RELEASE_GATE', gateReason: 'vsr_not_approved' },
  { code: 'M7_EFVP_BEFORE_GO_LIVE', gateReason: 'efvp_not_approved' },
];

/** Règle du registre non déclarée faute de valeur ou de forme représentable. */
export interface M7PendingRule {
  code: string;
  reason: string;
  contractRequest: string;
}

/** Règles actives du registre en attente d'une décision de contrat. */
export const M7_PENDING_RULES: readonly M7PendingRule[] = [
  {
    code: 'M7_NEW_HIRE_TRAINING',
    reason:
      '« avant la première action dans la fonction » : aucun nombre de jours au registre (forme calendar_days)',
    contractRequest: 'docs/contract-requests/2026-11-28-m7-formes-echeance.md',
  },
];

/** Variantes de délai selon un attribut (la règle porte `declared`). */
export const M7_RULE_VARIANTS = [
  {
    rule: 'M7_PERIODIC_REVIEW',
    attribute: 'riskClass',
    declared: M7_PERIODIC_REVIEW_DAYS.high,
    values: { ...M7_PERIODIC_REVIEW_DAYS },
    unit: 'calendar_days',
  },
  {
    rule: 'M7_AUDIT_TRAIL_REVIEW',
    attribute: 'riskClass',
    declared: M7_AUDIT_TRAIL_REVIEW_DAYS.high,
    values: { ...M7_AUDIT_TRAIL_REVIEW_DAYS },
    unit: 'calendar_days',
  },
  {
    rule: 'M7_SUPPLIER_REVIEW',
    attribute: 'riskClass',
    declared: M7_SUPPLIER_REVIEW_DAYS.high,
    values: { ...M7_SUPPLIER_REVIEW_DAYS },
    unit: 'calendar_days',
  },
  {
    rule: 'M7_CAPA_PLAN',
    attribute: 'gvpRiskLevel',
    declared: M7_CAPA_PLAN_DAYS.default,
    values: { ...M7_CAPA_PLAN_DAYS },
    unit: 'calendar_days',
  },
] as const;

/** Classes de conservation de M7 (INT-10). */
export const M7_RETENTION_CLASSES: readonly RetentionClassDef[] = [
  {
    code: 'M7_INCIDENT_REGISTER_RETENTION',
    version: 1,
    titleKey: 'm7.retention.incident_register.title',
    legalBasis: findRegisteredRule('M7_INCIDENT_REGISTER_RETENTION')?.legalBasis ?? 'interne',
    /** Point de départ : `awareAt` (QO 7 : à confirmer dans le règlement, art. 8). */
    trigger: 'custom',
    /** « Au moins 5 ans » : 5 ans, destruction impossible avant ; revue ensuite. */
    durationYears: 5,
    endAction: 'review',
  },
  {
    /** Enregistrements de qualité et de validation (DECISIONS_2026-11-29b, QO-64) : indéterminée. */
    code: 'M7_QUALITY_RECORDS_INDEFINITE',
    version: 1,
    titleKey: 'm7.retention.quality_records.title',
    legalBasis: findRegisteredRule('M7_QUALITY_RECORDS_INDEFINITE')?.legalBasis ?? 'interne',
    trigger: 'custom',
    durationYears: null,
    endAction: 'review',
  },
];
