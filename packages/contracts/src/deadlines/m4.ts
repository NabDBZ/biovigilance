/**
 * Règles d'échéance de M4 (`M4_rappels_penuries_rsd.md` §6 ; registre
 * `04_registres_transverses.md` §2, lignes 70 à 110).
 *
 * Chaque règle est construite par {@link m4Rule} à partir du **registre généré**
 * (`RULE_CODE_REGISTRY`) : le code doit y figurer, appartenir à M4, être actif et avoir la même
 * forme de calcul ; la base légale vient du registre (aucune recopie). Seuls les paramètres
 * numériques de la forme (`hours`, `days`, `months`…), les rappels, l'escalade et la nature de
 * la preuve sont donnés ici, d'après M4 §6.
 *
 * Valeurs prudentes : jours ouvrables comptés en jours civils tant que le flag
 * `deadlines.business_days.<RULE_CODE>` n'est pas approuvé ; aucun report de jour férié
 * (`holidayPolicy: 'none'`).
 *
 * @packageDocumentation
 */
import type {
  DeadlineComputation,
  DeadlineEvidenceKind,
  DeadlineReminderDef,
  DeadlineRuleDef,
  Recipient,
} from '../deadlines.js';
import { defineDeadlineRule } from '../deadlines.js';
import type { HolidayCalendar } from '../enums.js';
import type { RetentionClassDef } from '../manifest.js';
import { findRegisteredRule } from '../registry/index.js';

/** Clés de paramètre M0 des listes d'astreinte de M4 (M4 §6 ; M4-00 (b)). */
export const M4_ONCALL_KEYS = { rsd: 'm4.oncall.rsd', recall: 'm4.oncall.recall' } as const;

/** Calendriers de jours fériés des règles en jours ouvrables (QC et fédéral ; M4-02). */
export const M4_BUSINESS_DAY_CALENDARS: HolidayCalendar[] = ['CA_FED', 'QC'];

/** Profil de rappels et d'escalade d'une règle (M4 §6, « Rappels et escalade »). */
interface Profile {
  reminders?: DeadlineReminderDef[];
  escalation: { at: string; to: Recipient[] }[];
}

/**
 * Règles en heures : rappels à 50 %, 75 %, T−2 h et T0 au responsable et à la liste
 * d'astreinte ; escalade à T−4 h. La notification immédiate « à la création » n'est pas un
 * rappel du moteur (fraction > 0) : le module l'envoie lors de la planification.
 */
function hoursProfile(oncall: string | undefined, escalateTo: Recipient[]): Profile {
  const to: Recipient[] = [{ owner: true }, ...(oncall ? [{ oncall }] : [])];
  return {
    reminders: [
      { atFraction: 0.5, to },
      { atFraction: 0.75, to },
      { offset: 'PT-2H', to },
      { offset: 'P0D', to },
    ],
    escalation: [{ at: 'PT-4H', to: escalateTo }],
  };
}

/** Règles en jours : rappels par défaut du moteur (J−5, J−2, J0) ; escalade à J−1. */
function daysProfile(escalateTo: Recipient[]): Profile {
  return { escalation: [{ at: 'P-1D', to: escalateTo }] };
}

/**
 * Relances des destinataires sans réponse (paramètre SOP, défaut 2 j, 5 j, 10 j ; GUI-0039) :
 * l'échéance porte la 1re relance (2 j) avec les rappels d'une règle courte (H−24, H−4) ; les
 * relances suivantes sont des **rappels multiples** de la même règle, à jour 0 + 5 et jour 0 + 10
 * (08 h HE ; décision M0-59b, aucun nouveau code).
 */
const FOLLOWUP_TO: Recipient[] = [{ owner: true }];
const FOLLOWUP: Profile = {
  reminders: [
    { offset: 'PT-24H', to: FOLLOWUP_TO },
    { offset: 'PT-4H', to: FOLLOWUP_TO },
    { afterDay0: 'P5D', to: FOLLOWUP_TO },
    { afterDay0: 'P10D', to: FOLLOWUP_TO },
  ],
  escalation: [{ at: 'P-1D', to: [{ owner: true }, { role: 'qa' }] }],
};

const QA: Recipient = { role: 'qa' };
const QP_RSD: Recipient = { role: 'qp_rsd' };
const PV_HEAD: Recipient = { role: 'pv_head' };

/** Heures, rappel : astreinte `m4.oncall.recall`, escalade au responsable AQ et à `pv_head`. */
const HOURS_RECALL = hoursProfile(M4_ONCALL_KEYS.recall, [QA, PV_HEAD]);
/** Heures, RSD : astreinte `m4.oncall.rsd`, escalade au responsable AQ et au `qp_rsd`. */
const HOURS_RSD = hoursProfile(M4_ONCALL_KEYS.rsd, [QA, QP_RSD]);
/** Heures, autres domaines (RAMQ) : pas de liste d'astreinte prévue par M4 §6. */
const HOURS_OTHER = hoursProfile(undefined, [QA]);
/** Jours, hors RSD. */
const DAYS = daysProfile([{ owner: true }, QA]);
/** Jours, RSD. */
const DAYS_RSD = daysProfile([{ owner: true }, QP_RSD, QA]);

/** Erreur de déclaration d'une règle M4 non conforme au registre. */
export class M4RuleRegistryError extends Error {
  constructor(code: string, problem: string) {
    super(`règle ${code} : ${problem}`);
    this.name = 'M4RuleRegistryError';
  }
}

/**
 * Construit une règle de M4 à partir du registre généré : contrôle d'appartenance, de statut et
 * de forme, base légale reprise du registre, puis validation par `defineDeadlineRule`.
 */
export function m4Rule(
  code: string,
  computation: DeadlineComputation,
  evidenceKinds: DeadlineEvidenceKind[],
  profile: Profile,
  version = 1,
): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code) throw new M4RuleRegistryError(code, 'absente du registre 04 §2');
  if (reg.module !== 'm4') throw new M4RuleRegistryError(code, `appartient à ${reg.module}`);
  if (reg.status !== 'active') throw new M4RuleRegistryError(code, `statut ${reg.status}`);
  if (reg.shape !== computation.kind) {
    throw new M4RuleRegistryError(code, `forme ${computation.kind}, registre ${reg.shape}`);
  }
  const key = code.toLowerCase();
  return defineDeadlineRule({
    code,
    version,
    module: 'm4',
    titleKey: `m4.deadlines.${key}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m4.deadlines.${key}.day0`,
    computation,
    holidayPolicy: 'none',
    ...(computation.kind === 'business_days'
      ? { holidayCalendars: M4_BUSINESS_DAY_CALENDARS }
      : {}),
    ...(profile.reminders ? { reminders: profile.reminders } : {}),
    escalation: profile.escalation,
    evidenceKinds,
  });
}

const h = (hours: number): DeadlineComputation => ({ kind: 'hours', hours });
const cd = (days: number): DeadlineComputation => ({ kind: 'calendar_days', days });
const bd = (days: number): DeadlineComputation => ({ kind: 'business_days', days });
const mo = (months: number): DeadlineComputation => ({ kind: 'months', months });
const before = (months: number): DeadlineComputation => ({
  kind: 'offset_before',
  amount: months,
  unit: 'months',
});
const EXPLICIT: DeadlineComputation = { kind: 'explicit' };

const ACK: DeadlineEvidenceKind[] = ['submission_ack'];
const STATE: DeadlineEvidenceKind[] = ['entity_state'];
const PROOF: DeadlineEvidenceKind[] = ['manual_with_document'];
const ACK_OR_PROOF: DeadlineEvidenceKind[] = ['submission_ack', 'manual_with_document'];
/**
 * Affichage sur le site des pénuries (acte manuel **sans signature**, M4 §3.2) : état de l'entité
 * (n° HPS consigné et pièce jointe de la capture). `manual_with_document` reste admis (preuve
 * signée `approved`). Version 2 de ces règles (demande 2026-12-10-m4-recall-shortage).
 */
const POSTED: DeadlineEvidenceKind[] = ['entity_state', 'manual_with_document'];

// ───────────────────────────── Rappels (RAD C.01.051, GUI-0039) ─────────────────────────────

/** Règles d'échéance des rappels (15). */
export const M4_RECALL_RULES: readonly DeadlineRuleDef[] = [
  m4Rule('M4_RECALL_HC_INITIAL_24H', h(24), ACK, HOURS_RECALL),
  m4Rule('M4_RECALL_COMMS_PRELAUNCH', EXPLICIT, STATE, DAYS),
  m4Rule('M4_RECALL_HC_STRATEGY_72H', h(72), ACK, HOURS_RECALL),
  m4Rule('M4_RECALL_CUSTOMER_NOTICE_T1_24H', h(24), STATE, HOURS_RECALL),
  m4Rule('M4_RECALL_CUSTOMER_NOTICE_T2_2BD', bd(2), STATE, DAYS),
  m4Rule('M4_RECALL_CUSTOMER_NOTICE_T3_3BD', bd(3), STATE, DAYS),
  m4Rule('M4_RECALL_HC_ADDITIONAL_COMMS', EXPLICIT, ACK, DAYS),
  m4Rule('M4_RECALL_PRELIM_REPORT_T1_5BD', bd(5), ACK, DAYS),
  m4Rule('M4_RECALL_PRELIM_REPORT_T2_10BD', bd(10), ACK, DAYS),
  m4Rule('M4_RECALL_PRELIM_REPORT_T3_15BD', bd(15), ACK, DAYS),
  // Paramètre SOP (défaut : 2 j, 5 j, 10 j) : la règle porte la 1re relance (2 j) ; les relances
  // de 5 j et 10 j sont des rappels `afterDay0` de la même règle (M0-59b).
  m4Rule('M4_RECALL_FOLLOWUP_NONRESPONDER', cd(2), STATE, FOLLOWUP),
  m4Rule('M4_RECALL_FINAL_REPORT_30D', cd(30), ACK, DAYS),
  m4Rule('M4_RECALL_ORDERED_START_24H', h(24), ACK, HOURS_RECALL),
  m4Rule('M4_RECALL_ORDERED_END_24H', h(24), ACK, HOURS_RECALL),
  // 12 mois « à confirmer » (M4 Q18 : annuel, valeur prudente).
  m4Rule('M4_RECALL_MOCK_ANNUAL', mo(12), STATE, DAYS),
];

// ───────────────────────────── Plaintes (SOP ; GUI-0001) ─────────────────────────────

/** Règles d'échéance des plaintes (3). */
export const M4_COMPLAINT_RULES: readonly DeadlineRuleDef[] = [
  m4Rule('M4_COMPLAINT_TRIAGE_1BD', bd(1), STATE, DAYS),
  m4Rule('M4_COMPLAINT_AE_HANDOFF_1D', cd(1), STATE, DAYS),
  m4Rule('M4_COMPLAINT_INVESTIGATION_30D', cd(30), STATE, DAYS),
];

// ───────────────────────────── Pénuries, cessations, demandes ─────────────────────────────

/** Règles d'échéance des pénuries, cessations, absences de vente et demandes (12). */
export const M4_SHORTAGE_RULES_DEFS: readonly DeadlineRuleDef[] = [
  m4Rule('M4_SHORTAGE_ANTICIPATED_GT6M', before(6), POSTED, DAYS, 2),
  m4Rule('M4_SHORTAGE_ANTICIPATED_LE6M_5D', cd(5), POSTED, DAYS, 2),
  m4Rule('M4_SHORTAGE_UNANTICIPATED_5D', cd(5), POSTED, DAYS, 2),
  m4Rule('M4_SHORTAGE_UPDATE_2D', cd(2), POSTED, DAYS, 2),
  m4Rule('M4_SHORTAGE_END_2D', cd(2), POSTED, DAYS, 2),
  m4Rule('M4_DISCONTINUATION_GT12M', before(12), POSTED, DAYS, 2),
  m4Rule('M4_DISCONTINUATION_LE12M_5D', cd(5), POSTED, DAYS, 2),
  m4Rule('M4_DISCONTINUATION_UPDATE_5D', cd(5), PROOF, DAYS),
  m4Rule('M4_DISCONTINUATION_MINISTER_30D', cd(30), ACK, DAYS),
  // L'alerte préventive à « dernière vente + 10 mois » précède le jour 0 : elle n'est pas un
  // rappel du moteur (décalage relatif à l'échéance) ; M4-13 la planifie comme tâche.
  m4Rule('M4_NO_SALE_12M_MINISTER_30D', cd(30), ACK, DAYS),
  m4Rule('M4_SHORTAGE_HC_INFO_REQUEST', EXPLICIT, ACK, DAYS),
  m4Rule('M4_RAMQ_STOCK_INFO_24H', h(24), ACK, HOURS_OTHER),
];

// ───────────────────────────── Substances désignées (RSD, CS-GD-016) ─────────────────────────────

/** Règles d'échéance RSD (12). */
export const M4_RSD_RULES: readonly DeadlineRuleDef[] = [
  // Preuve : `policeReportedAt` + n° de dossier (état de l'incident) ou pièce du rapport de police.
  m4Rule('M4_RSD_THEFT_POLICE_24H', h(24), ['entity_state', 'manual_with_document'], HOURS_RSD),
  m4Rule('M4_RSD_THEFT_MINISTER_72H', h(72), ACK_OR_PROOF, HOURS_RSD),
  m4Rule('M4_RSD_LOSS_MINISTER_72H', h(72), ACK_OR_PROOF, HOURS_RSD),
  m4Rule('M4_RSD_LICENCE_PERMIT_LOSS_72H', h(72), ACK, HOURS_RSD),
  m4Rule('M4_RSD_SUSPICIOUS_TX_72H', h(72), ACK, HOURS_RSD),
  m4Rule('M4_RSD_RECEIPT_COUNT_24H', h(24), STATE, HOURS_RSD),
  // Jour 0 = dernier jour du mois ; échéance « avant la première transaction du mois suivant
  // (défaut : 1er jour, 08 h 00) » : ancre au 1er du mois suivant à 08:00 HE (QO-86, M0-59b).
  // La clôture anticipée par la première transaction se fait par `markMet` (M4-15).
  m4Rule(
    'M4_RSD_MONTH_END_COUNT',
    { kind: 'anchor', anchor: 'day_of_next_month', day: 1, atLocalTime: '08:00' },
    ['document_signed'],
    DAYS_RSD,
  ),
  // « due = 15 du mois suivant, 23 h 59 » : jour 0 = dernier jour du mois.
  m4Rule(
    'M4_RSD_MONTHLY_REPORT_15D',
    { kind: 'anchor', anchor: 'day_of_next_month', day: 15 },
    ACK,
    DAYS_RSD,
  ),
  // 5 jours « paramètre ; à confirmer avec la SSN » (M4 Q10).
  m4Rule('M4_RSD_MONTHLY_RESUBMISSION', cd(5), ACK, DAYS_RSD),
  m4Rule('M4_RSD_FINAL_REPORT_3M', mo(3), ACK, DAYS_RSD),
  // « Immédiat (défaut : 24 h) ».
  m4Rule('M4_RSD_DESTRUCTION_DECLARATION', h(24), ['document_signed'], HOURS_RSD),
  m4Rule('M4_RSD_PENDING_DESTRUCTION_AGE', cd(90), STATE, DAYS_RSD),
];

/** Règle active du registre que M4 ne peut pas encore déclarer (forme non représentable). */
export interface M4PendingRule {
  code: string;
  /** Problème de représentation. */
  problem: string;
  /** Question ouverte et demande de contrat correspondantes. */
  questionId: string;
  contractRequest: string;
}

/**
 * Règles actives du registre non déclarées au manifeste : aucune depuis `@biovigil/contracts`
 * 0.2.0 (`M4_RSD_MONTH_END_COUNT` déclarée avec `anchor.atLocalTime`, QO-86).
 */
export const M4_PENDING_RULES: readonly M4PendingRule[] = [];

/** Toutes les règles d'échéance déclarées par M4 (les 42 codes actifs du registre). */
export const M4_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  ...M4_RECALL_RULES,
  ...M4_COMPLAINT_RULES,
  ...M4_SHORTAGE_RULES_DEFS,
  ...M4_RSD_RULES,
];

/**
 * Classes de conservation de M4 (INT-10 ; registre 04 §2, ligne 167 ; REQ-M4-071) : au moins le
 * plus long de « DLU + 1 an » (BPF) et de « 2 ans » (RSD art. 87). Aucune purge automatique dans
 * M4 : durée indéterminée et revue par la procédure de M7 (valeur prudente).
 */
export const M4_RETENTION_CLASSES: readonly RetentionClassDef[] = [
  {
    code: 'M4_SUPPLY_RETENTION_NO_PURGE',
    version: 1,
    titleKey: 'm4.retention.supply_no_purge.title',
    legalBasis:
      findRegisteredRule('M4_SUPPLY_RETENTION_NO_PURGE')?.legalBasis ??
      'RAD C.02.021 à C.02.023 ; RSD art. 87',
    trigger: 'created',
    durationYears: null,
    endAction: 'review',
  },
];

/** Règle de M4 par code (lève une erreur si le code n'est pas déclaré). */
export function m4DeadlineRule(code: string): DeadlineRuleDef {
  const rule = M4_DEADLINE_RULES.find((r) => r.code === code);
  if (!rule) throw new M4RuleRegistryError(code, 'non déclarée par M4');
  return rule;
}

// ───────────────────────────── Sélection des règles (M4 §6, lot M4-02) ─────────────────────────────

/** Code de règle appliqué à une pénurie, avec la valeur `M4Shortage.rule` correspondante. */
export interface M4ShortageRuleSelection {
  code:
    | 'M4_SHORTAGE_ANTICIPATED_GT6M'
    | 'M4_SHORTAGE_ANTICIPATED_LE6M_5D'
    | 'M4_SHORTAGE_UNANTICIPATED_5D';
  rule: 'anticipated_gt_6m' | 'anticipated_le_6m' | 'unanticipated';
}

/** Code de règle appliqué à une cessation de vente. */
export interface M4DiscontinuationRuleSelection {
  code: 'M4_DISCONTINUATION_GT12M' | 'M4_DISCONTINUATION_LE12M_5D';
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Date `AAAA-MM-JJ` (ou instant ISO, dont seule la date est lue) → composantes. */
function dateParts(date: string): [number, number, number] {
  const m = ISO_DATE.exec(date.slice(0, 10));
  if (!m) throw new RangeError(`date AAAA-MM-JJ attendue : ${date}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
    throw new RangeError(`date inexistante : ${date}`);
  }
  return [y, mo, d];
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/**
 * Ajoute `months` mois (négatif : retranche) à une date locale ; si le jour n'existe pas dans le
 * mois d'arrivée, prend le dernier jour du mois (« au jour précédent si le jour n'existe pas »,
 * M4 §6 : 31 août − 6 mois = 28 ou 29 février).
 */
export function m4AddMonths(date: string, months: number): string {
  const [y, mo, d] = dateParts(date);
  const index = y * 12 + (mo - 1) + months;
  const ty = Math.floor(index / 12);
  const tm = index - ty * 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${pad(ty, 4)}-${pad(tm + 1)}-${pad(Math.min(d, last))}`;
}

/** Vrai si `later` est strictement postérieure à `day0` + `months` mois (dates locales). */
function moreThanMonthsAfter(day0: string, later: string, months: number): boolean {
  dateParts(later);
  return later.slice(0, 10) > m4AddMonths(day0, months);
}

/**
 * Règle d'une pénurie (fonction pure, M4 §6) : sans début prévu → `M4_SHORTAGE_UNANTICIPATED_5D` ;
 * début prévu à **plus** de 6 mois du jour 0 → `M4_SHORTAGE_ANTICIPATED_GT6M` (au moins 6 mois
 * avant) ; sinon (6 mois exactement ou moins) → `M4_SHORTAGE_ANTICIPATED_LE6M_5D`. Confirmation
 * tardive (`asOf`, date du jour) : si l'échéance « 6 mois avant » est déjà dépassée, la règle de
 * 5 jours s'applique (jour 0 conservé).
 */
export function selectShortageRule(
  day0: string,
  anticipatedStart?: string | null,
  asOf?: string,
): M4ShortageRuleSelection {
  dateParts(day0);
  if (!anticipatedStart) return { code: 'M4_SHORTAGE_UNANTICIPATED_5D', rule: 'unanticipated' };
  const gt6m = moreThanMonthsAfter(day0, anticipatedStart, 6);
  const late = asOf !== undefined && asOf.slice(0, 10) > m4AddMonths(anticipatedStart, -6);
  if (gt6m && !late) return { code: 'M4_SHORTAGE_ANTICIPATED_GT6M', rule: 'anticipated_gt_6m' };
  return { code: 'M4_SHORTAGE_ANTICIPATED_LE6M_5D', rule: 'anticipated_le_6m' };
}

/**
 * Règle d'une cessation (même logique, 12 mois) : date de cessation à plus de 12 mois de la
 * décision → `M4_DISCONTINUATION_GT12M` (au moins 12 mois avant) ; sinon
 * `M4_DISCONTINUATION_LE12M_5D` (5 jours après la décision).
 */
export function selectDiscontinuationRule(
  decisionDate: string,
  discontinuationDate: string,
  asOf?: string,
): M4DiscontinuationRuleSelection {
  dateParts(decisionDate);
  const gt12m = moreThanMonthsAfter(decisionDate, discontinuationDate, 12);
  const late = asOf !== undefined && asOf.slice(0, 10) > m4AddMonths(discontinuationDate, -12);
  if (gt12m && !late) return { code: 'M4_DISCONTINUATION_GT12M' };
  return { code: 'M4_DISCONTINUATION_LE12M_5D' };
}

/** Règles d'un rappel selon sa classe : avis aux clients et rapport préliminaire (M4 §6). */
export function recallClassRules(recallClass: 'I' | 'II' | 'III'): {
  customerNotice: string;
  preliminaryReport: string;
} {
  if (recallClass === 'I') {
    return {
      customerNotice: 'M4_RECALL_CUSTOMER_NOTICE_T1_24H',
      preliminaryReport: 'M4_RECALL_PRELIM_REPORT_T1_5BD',
    };
  }
  if (recallClass === 'II') {
    return {
      customerNotice: 'M4_RECALL_CUSTOMER_NOTICE_T2_2BD',
      preliminaryReport: 'M4_RECALL_PRELIM_REPORT_T2_10BD',
    };
  }
  return {
    customerNotice: 'M4_RECALL_CUSTOMER_NOTICE_T3_3BD',
    preliminaryReport: 'M4_RECALL_PRELIM_REPORT_T3_15BD',
  };
}

/**
 * Règles programmées pour un type d'incident RSD (M4 §6). Prudence `undetermined` (§3.1 E,
 * `m4.rsd.treat_undetermined_as_theft`) : police 24 h, ministre 72 h (vol et perte). Perte
 * explicable : consignation (art. 83), aucune déclaration séparée.
 */
export function rsdIncidentRules(type: string): string[] {
  switch (type) {
    case 'theft':
      return ['M4_RSD_THEFT_POLICE_24H', 'M4_RSD_THEFT_MINISTER_72H'];
    case 'undetermined':
      return ['M4_RSD_THEFT_POLICE_24H', 'M4_RSD_THEFT_MINISTER_72H', 'M4_RSD_LOSS_MINISTER_72H'];
    case 'unexplained_loss':
    case 'inventory_discrepancy':
    case 'transit_loss':
      return ['M4_RSD_LOSS_MINISTER_72H'];
    case 'licence_permit_loss':
      return ['M4_RSD_LICENCE_PERMIT_LOSS_72H'];
    case 'suspicious_transaction':
      return ['M4_RSD_SUSPICIOUS_TX_72H'];
    default:
      return [];
  }
}
