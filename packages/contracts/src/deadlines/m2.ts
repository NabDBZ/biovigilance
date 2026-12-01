/**
 * Règles d'échéance de M2 (`M2_rapports_signaux.md` §6 ; registre `04_registres_transverses.md`
 * §2, lignes 29 à 57) et calculs codés du §6 (`computePeriods`, `validateNoGap`, `addHoursUtc`,
 * `dueCalendarDays`).
 *
 * Chaque règle est construite par {@link m2Rule} à partir du **registre généré**
 * (`RULE_CODE_REGISTRY`) : le code doit y figurer, appartenir à M2, être actif et avoir la même
 * forme de calcul ; la base légale vient du registre (aucune recopie). Seuls les paramètres de la
 * forme (valeur par défaut du §6), les rappels, l'escalade et la preuve sont donnés ici.
 *
 * Valeurs prudentes : jours ouvrables comptés en jours civils tant que le flag
 * `deadlines.business_days.<RULE_CODE>` n'est pas approuvé (DC-M2-02) ; aucun report de jour
 * férié (`holidayPolicy: 'none'`). Preuve d'une transmission : `submission.receipt.confirmed`,
 * `metAt` = réception officielle par Santé Canada (INT-03) ; M2 appelle `deadlines.markMet`.
 *
 * Exclusion : `M2_RETENTION_25Y` est une classe de conservation ({@link M2_RETENTION_CLASSES}),
 * pas une règle du moteur (INT-10).
 *
 * Variantes de délai selon un attribut de l'entité (90 j si la période dépasse 12 mois, 7 j si
 * `emergingIssue`, 60 ou 90 j selon la priorité) : le contrat 0.2.0 ne permet pas de choisir la
 * valeur à la planification (le `computationOverride` libre a été refusé, décision m1-contrats
 * §4) ; elles sont décrites dans {@link M2_RULE_VARIANTS} et font l'objet de la demande
 * `docs/contract-requests/2026-11-28-m2-variantes-echeance.md`.
 *
 * @packageDocumentation
 */
import type { IsoDate, IsoInstant } from '../common.js';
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

/** Erreur de déclaration d'une règle M2 non conforme au registre. */
export class M2RuleRegistryError extends Error {
  constructor(code: string, problem: string) {
    super(`règle ${code} : ${problem}`);
    this.name = 'M2RuleRegistryError';
  }
}

/** Calendriers des règles en jours ouvrables (fédéral et Québec ; INT-09). */
export const M2_BUSINESS_DAY_CALENDARS: HolidayCalendar[] = ['CA_FED', 'QC'];

interface M2RuleSpec {
  computation: DeadlineComputation;
  evidenceKinds: DeadlineEvidenceKind[];
  reminders?: DeadlineReminderDef[];
  escalation?: { at: string; to: Recipient[] }[];
  taskType?: string;
}

/**
 * Construit une règle de M2 à partir du registre généré : contrôle d'appartenance, de statut et
 * de forme, base légale reprise du registre, puis validation par `defineDeadlineRule`.
 */
export function m2Rule(code: string, spec: M2RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code) throw new M2RuleRegistryError(code, 'absente du registre 04 §2');
  if (reg.module !== 'm2') throw new M2RuleRegistryError(code, `appartient à ${reg.module}`);
  if (reg.status !== 'active') {
    throw new M2RuleRegistryError(code, `statut « ${reg.status} » au registre`);
  }
  if (reg.shape !== spec.computation.kind) {
    throw new M2RuleRegistryError(
      code,
      `forme « ${spec.computation.kind} », registre « ${reg.shape ?? 'aucune'} »`,
    );
  }
  const key = code.slice('M2_'.length).toLowerCase();
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm2',
    titleKey: `m2.deadlines.${key}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m2.deadlines.${key}.day0`,
    computation: spec.computation,
    holidayPolicy: 'none',
    ...(spec.computation.kind === 'business_days'
      ? { holidayCalendars: M2_BUSINESS_DAY_CALENDARS }
      : {}),
    ...(spec.reminders ? { reminders: spec.reminders } : {}),
    ...(spec.escalation ? { escalation: spec.escalation } : {}),
    evidenceKinds: spec.evidenceKinds,
    ...(spec.taskType ? { taskType: spec.taskType } : {}),
  });
}

const owner: Recipient = { owner: true };
const pvHead: Recipient = { role: 'pv_head' };
const pvSpecialist: Recipient = { role: 'pv_specialist' };
const regAffairs: Recipient = { role: 'regulatory_affairs' };

const days = (n: number): DeadlineComputation => ({ kind: 'calendar_days', days: n });
const hours = (n: number): DeadlineComputation => ({ kind: 'hours', hours: n });
const months = (n: number): DeadlineComputation => ({ kind: 'months', months: n });
const businessDays = (n: number): DeadlineComputation => ({ kind: 'business_days', days: n });
const explicit: DeadlineComputation = { kind: 'explicit' };

/** Rappels « J-n » (avant l'échéance) au responsable. */
const before = (offsets: number[], to: Recipient[] = [owner]): DeadlineReminderDef[] =>
  offsets.map((n) => ({ offset: n === 0 ? 'P0D' : `P-${n}D`, to }));
/** Rappels « H+n » (depuis l'heure 0) au responsable. */
const afterHours = (offsets: number[], to: Recipient[] = [owner]): DeadlineReminderDef[] =>
  offsets.map((n) => ({ afterDay0: `PT${n}H`, to }));

const SUBMITTED: DeadlineEvidenceKind[] = ['submission_ack'];
const STATE: DeadlineEvidenceKind[] = ['entity_state'];
const SIGNED: DeadlineEvidenceKind[] = ['document_signed'];

// ───────────────────────────── Valeurs par défaut (§6) ─────────────────────────────

/** Délai de finalisation du RSA (`m2.asr.finalize_days`), période ≤ 12 mois. */
export const M2_ASR_FINALIZE_DAYS = 70;
/** Délai de finalisation du RSA si la période dépasse 12 mois (ICH E2C(R2) §2.8.3). */
export const M2_ASR_FINALIZE_DAYS_LONG_PERIOD = 90;
/** Échéance provisoire d'une demande sans date (`m2.hc_request.provisional_days`, à confirmer). */
export const M2_HC_REQUEST_PROVISIONAL_DAYS = 30;
/** Avertissement si une demande laisse moins de N jours sans `seriousImminentRisk`. */
export const M2_IRSR_SHORT_NOTICE_WARNING_DAYS = 30;
/** Escalade immédiate si une demande laisse moins de N jours. */
export const M2_IRSR_IMMEDIATE_ESCALATION_DAYS = 10;
/** Cible « sans tarder » d'un avis de changement important (`m2.sig_change.target_hours`, QO 4). */
export const M2_SIG_CHANGE_TARGET_HOURS = 72;
/** Délai réglementaire d'un avis de mesure étrangère (RAD C.01.050). */
export const M2_FOREIGN_ACTION_HOURS = 72;
/** Triage dû d'une mesure étrangère (H+4, cible interne à confirmer). */
export const M2_FOREIGN_TRIAGE_DUE_HOURS = 4;
/** Suivi d'une mesure étrangère (`m2.foreign.follow_up_days`, à confirmer). */
export const M2_FOREIGN_FOLLOWUP_DAYS = 30;
/** Cycle de veille par défaut et maximum imposé par validation (`checkEveryHours`). */
export const M2_FOREIGN_WATCH_HOURS = { default: 24, max: 72 } as const;
/** Cadence par défaut d'une règle de détection (`cadenceDays`). */
export const M2_SIGNAL_DETECTION_CADENCE_DAYS = 30;
/** Validation d'un signal (interne, à confirmer) ; 7 j si `emergingIssue`. */
export const M2_SIGNAL_VALIDATION_DAYS = { default: 30, emergingIssue: 7 } as const;
/** Évaluation d'un signal selon la priorité (interne, à confirmer). */
export const M2_SIGNAL_ASSESSMENT_DAYS = { high: 30, medium: 60, low: 90 } as const;
/** Délai prudent d'une clarification de PGR sans date (borne basse de la fourchette 15-30 j). */
export const M2_RMP_CLARIFICATION_FALLBACK_DAYS = 15;

/**
 * Règles d'échéance datées de M2 : les 28 lignes actives du registre (la ligne 57 est une classe
 * de conservation).
 */
export const M2_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  // ───────── RSA et RSSP (REQ-M2-001, 002, 009, 005, 011, 031) ─────────
  /** DLP : échéance fournie (`dueAt` = `periodEnd` 23:59:59 HE) ; gel des données. */
  m2Rule('M2_HC_ASR_DLP', {
    computation: explicit,
    reminders: before([30, 7], [pvSpecialist]),
    evidenceKinds: STATE,
  }),
  m2Rule('M2_HC_ASR_FINALIZE_70D', {
    computation: days(M2_ASR_FINALIZE_DAYS),
    reminders: before([20, 10, 5, 2, 0]),
    escalation: [{ at: 'P-5D', to: [pvHead] }],
    evidenceKinds: SIGNED,
  }),
  /** Échéance de la lettre ; à défaut, provisoire (`dueAt` = réception + 30 j, à confirmer). */
  m2Rule('M2_HC_ASR_REQUEST_DUE', {
    computation: explicit,
    reminders: before([10, 5, 2, 0]),
    escalation: [{ at: 'P-5D', to: [pvHead] }],
    evidenceKinds: SUBMITTED,
  }),
  /** Escalade immédiate si moins de 10 j : faite par M2 à la planification. */
  m2Rule('M2_HC_IRSR_DUE', {
    computation: explicit,
    reminders: before([10, 5, 2, 0]),
    escalation: [{ at: 'P-5D', to: [pvHead] }],
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_CASE_FORMS_DUE', {
    computation: explicit,
    reminders: before([10, 5, 2, 0]),
    escalation: [{ at: 'P-5D', to: [pvHead] }],
    evidenceKinds: SUBMITTED,
  }),
  /** Escalade au pv_head et à regulatory_affairs dès la réception (rappel à heure 0 + 1 min). */
  m2Rule('M2_HC_VANESSA_ORDER_DUE', {
    computation: explicit,
    reminders: [...before([10, 5, 2, 0]), { afterDay0: 'PT1M', to: [pvHead, regAffairs] }],
    evidenceKinds: SUBMITTED,
  }),
  // ───────── Changement important et mesures étrangères (REQ-M2-004, 021, 024, 025, 022) ─────────
  m2Rule('M2_HC_SIG_CHANGE_NOTIFY', {
    computation: hours(M2_SIG_CHANGE_TARGET_HOURS),
    reminders: afterHours([24, 48, 60]),
    escalation: [{ at: 'PT-48H', to: [pvHead] }],
    evidenceKinds: SUBMITTED,
  }),
  /** Heure 0 = `awarenessAt` (heures réelles, heure d'été incluse) ; H+4 = triage dû. */
  m2Rule('M2_HC_FOREIGN_ACTION_72H', {
    computation: hours(M2_FOREIGN_ACTION_HOURS),
    reminders: afterHours([M2_FOREIGN_TRIAGE_DUE_HOURS, 24, 48, 60, 68]),
    escalation: [
      { at: 'PT-48H', to: [pvHead] },
      { at: 'PT-24H', to: [pvHead] },
    ],
    evidenceKinds: [...SUBMITTED, 'manual_with_document'],
  }),
  m2Rule('M2_HC_FOREIGN_FOLLOWUP', {
    computation: days(M2_FOREIGN_FOLLOWUP_DAYS),
    reminders: before([5, 0]),
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_FOREIGN_EMAIL_FALLBACK_ESG', {
    computation: businessDays(1),
    reminders: afterHours([4, 8]),
    evidenceKinds: SUBMITTED,
  }),
  /** Alerte au dépassement ; escalade si deux cycles sont manqués (M2 compte les cycles). */
  m2Rule('M2_FOREIGN_WATCH_CYCLE', {
    computation: hours(M2_FOREIGN_WATCH_HOURS.default),
    reminders: [{ offset: 'P0D', to: [pvSpecialist] }],
    escalation: [{ at: 'P0D', to: [pvHead] }],
    evidenceKinds: STATE,
  }),
  // ───────── Signaux (REQ-M2-014, 015, 016, 018) ─────────
  m2Rule('M2_SIGNAL_DETECTION_CYCLE', {
    computation: days(M2_SIGNAL_DETECTION_CADENCE_DAYS),
    reminders: before([2, 0]),
    evidenceKinds: STATE,
  }),
  m2Rule('M2_SIGNAL_VALIDATION', {
    computation: days(M2_SIGNAL_VALIDATION_DAYS.default),
    reminders: before([7, 2, 0]),
    escalation: [{ at: 'P0D', to: [pvHead] }],
    evidenceKinds: STATE,
  }),
  /** Valeur la plus courte (priorité `high`) tant que la variante n'est pas représentable. */
  m2Rule('M2_SIGNAL_ASSESSMENT', {
    computation: days(M2_SIGNAL_ASSESSMENT_DAYS.high),
    reminders: before([10, 2, 0]),
    evidenceKinds: SIGNED,
  }),
  m2Rule('M2_SAFETY_MEETING_CYCLE', {
    computation: days(30),
    reminders: before([5]),
    evidenceKinds: STATE,
  }),
  // ───────── PGR et CSO-tRMP (REQ-M2-027, 030) ─────────
  /** Échéance de la lettre ; à défaut `dueAt` = réception + 15 j (borne prudente). */
  m2Rule('M2_HC_RMP_CLARIFICATION', {
    computation: explicit,
    reminders: before([5, 2, 0]),
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_RMP_UPDATE_ON_CHANGE', {
    computation: days(30),
    reminders: before([10, 2]),
    evidenceKinds: STATE,
  }),
  m2Rule('M2_HC_CSO_PROPOSED_TC_90D', {
    computation: days(90),
    reminders: before([30, 10, 2]),
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_CSO_TRMP_90D', {
    computation: days(90),
    reminders: before([30, 10, 5, 2, 0]),
    escalation: [{ at: 'P-5D', to: [pvHead] }],
    evidenceKinds: STATE,
  }),
  m2Rule('M2_HC_CSO_TRMP_ANNUAL', {
    computation: months(12),
    reminders: before([60, 30, 10]),
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_CSO_RETRO_PASS_24M', {
    computation: months(24),
    reminders: before([90, 30]),
    evidenceKinds: STATE,
  }),
  m2Rule('M2_HC_CSO_RETRO_PASS_REPORT_30M', {
    computation: months(30),
    reminders: before([90, 30, 10]),
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_CSO_PROSP_PASS_FINAL_48M', {
    computation: months(48),
    reminders: before([180, 90, 30]),
    evidenceKinds: SUBMITTED,
  }),
  m2Rule('M2_HC_CSO_MULTISURV_ANNUAL', {
    computation: months(12),
    reminders: before([30, 10]),
    evidenceKinds: SUBMITTED,
  }),
  // ───────── Communications sur les risques (REQ-M2-032) ─────────
  /** « Jalons S26 » non transcrits dans la spec : rappels par défaut du moteur (J-5, J-2, J0). */
  m2Rule('M2_HC_HPRC_STANDARD', { computation: businessDays(25), evidenceKinds: STATE }),
  m2Rule('M2_HC_HPRC_EXPEDITED', { computation: businessDays(10), evidenceKinds: STATE }),
  m2Rule('M2_HC_HPRC_URGENT_48H', {
    computation: hours(48),
    reminders: afterHours([12, 24, 40]),
    evidenceKinds: STATE,
  }),
  m2Rule('M2_HC_HPRC_DISTRIBUTION_14D', {
    computation: days(14),
    reminders: before([5, 2, 0]),
    evidenceKinds: STATE,
  }),
];

/** Règle de M2 par code. */
export function m2DeadlineRule(code: string): DeadlineRuleDef | undefined {
  return M2_DEADLINE_RULES.find((r) => r.code === code);
}

/**
 * Variante de délai d'une règle selon un attribut de l'entité (§6), non représentable par le
 * contrat 0.2.0 (demande `2026-11-28-m2-variantes-echeance`). La règle déclarée porte `default`.
 */
export interface M2RuleVariant {
  rule: string;
  /** Attribut de l'entité qui choisit la valeur. */
  attribute: string;
  /** Valeur déclarée dans la règle. */
  declared: number;
  /** Valeurs par valeur d'attribut. */
  values: Record<string, number>;
  unit: 'calendar_days' | 'hours';
}

/** Variantes du §6 en attente de décision (la règle déclarée porte la valeur `declared`). */
export const M2_RULE_VARIANTS: readonly M2RuleVariant[] = [
  {
    rule: 'M2_HC_ASR_FINALIZE_70D',
    attribute: 'periodLongerThan12Months',
    declared: M2_ASR_FINALIZE_DAYS,
    values: { false: M2_ASR_FINALIZE_DAYS, true: M2_ASR_FINALIZE_DAYS_LONG_PERIOD },
    unit: 'calendar_days',
  },
  {
    rule: 'M2_SIGNAL_VALIDATION',
    attribute: 'emergingIssue',
    declared: M2_SIGNAL_VALIDATION_DAYS.default,
    values: {
      false: M2_SIGNAL_VALIDATION_DAYS.default,
      true: M2_SIGNAL_VALIDATION_DAYS.emergingIssue,
    },
    unit: 'calendar_days',
  },
  {
    rule: 'M2_SIGNAL_ASSESSMENT',
    attribute: 'priority',
    declared: M2_SIGNAL_ASSESSMENT_DAYS.high,
    values: { ...M2_SIGNAL_ASSESSMENT_DAYS },
    unit: 'calendar_days',
  },
];

/** Classes de conservation de M2 (INT-10). */
export const M2_RETENTION_CLASSES: readonly RetentionClassDef[] = [
  {
    code: 'M2_RETENTION_25Y',
    version: 1,
    titleKey: 'm2.retention.records_25y.title',
    legalBasis: findRegisteredRule('M2_RETENTION_25Y')?.legalBasis ?? 'RAD C.01.020',
    trigger: 'created',
    durationYears: 25,
    /** Purge ensuite seulement sur décision QA. */
    endAction: 'review',
  },
];

// ───────────────────────────── Calculs codés (§6) ─────────────────────────────

/** Période de rapport : `start` et `end` (= DLP) inclus, dates civiles HE. */
export interface M2Period {
  /** Rang de la période (1 = période initiale). */
  index: number;
  start: IsoDate;
  /** Date de gel des données (DLP). */
  end: IsoDate;
}

/** Écart ou chevauchement entre deux périodes successives. */
export interface M2PeriodGap {
  /** Rang de la période qui suit l'écart. */
  index: number;
  /** Lendemain de la fin de la période précédente. */
  expectedStart: IsoDate;
  actualStart: IsoDate;
  kind: 'gap' | 'overlap' | 'inverted';
}

/** Erreur levée par {@link validateNoGap}. */
export class M2PeriodGapError extends Error {
  constructor(public readonly gaps: M2PeriodGap[]) {
    super(
      `périodes non contiguës : ${gaps.map((g) => `${g.kind} avant la période ${g.index}`).join(', ')}`,
    );
    this.name = 'M2PeriodGapError';
  }
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDate(d: IsoDate): { y: number; m: number; day: number } {
  const m = DATE_RE.exec(d);
  if (!m) throw new RangeError(`date ISO AAAA-MM-JJ attendue : ${d}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const day = Number(m[3]);
  const check = new Date(Date.UTC(y, mo - 1, day));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== day) {
    throw new RangeError(`date inexistante : ${d}`);
  }
  return { y, m: mo, day };
}

function formatDate(t: Date): IsoDate {
  return t.toISOString().slice(0, 10);
}

/** Jour 0 + N jours civils (le jour 0 ne compte pas : `dueCalendarDays('2027-01-01', 1)` = 2 janv.). */
export function dueCalendarDays(day0: IsoDate, n: number): IsoDate {
  if (!Number.isInteger(n)) throw new RangeError('nombre de jours entier attendu');
  const { y, m, day } = parseDate(day0);
  return formatDate(new Date(Date.UTC(y, m - 1, day + n)));
}

/** Date + N mois, même quantième (dernier jour du mois s'il n'existe pas), comme le moteur M0. */
export function addMonthsToDate(date: IsoDate, n: number): IsoDate {
  if (!Number.isInteger(n)) throw new RangeError('nombre de mois entier attendu');
  const { y, m, day } = parseDate(date);
  const total = y * 12 + (m - 1) + n;
  const ty = Math.floor(total / 12);
  const tm = total - ty * 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return formatDate(new Date(Date.UTC(ty, tm, Math.min(day, last))));
}

/** Instant + N heures réelles (UTC ; le passage à l'heure d'été n'a aucun effet). */
export function addHoursUtc(t0: IsoInstant, h: number): IsoInstant {
  const t = Date.parse(t0);
  if (Number.isNaN(t) || !t0.endsWith('Z')) throw new RangeError(`instant UTC attendu : ${t0}`);
  if (!Number.isFinite(h)) throw new RangeError("nombre d'heures attendu");
  return new Date(t + h * 3_600_000).toISOString();
}

/**
 * Calcule la période initiale et les suivantes, sans écart (REQ-M2-001, 002) :
 * - 1re DLP = premier anniversaire de l'ancre (IBD, tous les `months` mois), moins 1 jour, qui
 *   soit postérieur ou égal à `firstSale` ; la période initiale va de `firstSale` à cette DLP
 *   (durée ≤ `months`) ;
 * - période n+1 : `start` = `end(n)` + 1 jour ; `end` = anniversaire suivant − 1 jour (soit
 *   `start` + `months` − 1 jour, calculé depuis l'ancre pour éviter toute dérive des fins de
 *   mois).
 *
 * Convention de la DLP **à confirmer** (QO 3) : IBD au 15 juin ⇒ DLP le 14 juin.
 */
export function computePeriods(
  firstSale: IsoDate,
  anchor: IsoDate,
  months = 12,
  count = 10,
): M2Period[] {
  if (!Number.isInteger(months) || months < 1 || months > 12) {
    throw new RangeError('durée de période de 1 à 12 mois attendue');
  }
  if (!Number.isInteger(count) || count < 1) throw new RangeError('nombre de périodes ≥ 1 attendu');
  parseDate(firstSale);
  const a = parseDate(anchor);
  const f = parseDate(firstSale);
  const dlp = (k: number) => dueCalendarDays(addMonthsToDate(anchor, k * months), -1);
  // Point de départ : nombre de périodes entières entre l'ancre et la 1re vente, moins une marge.
  let k = Math.floor(((f.y - a.y) * 12 + (f.m - a.m)) / months) - 1;
  while (dlp(k) < firstSale) k += 1;
  while (dlp(k - 1) >= firstSale) k -= 1;
  const periods: M2Period[] = [];
  let start = firstSale;
  for (let i = 0; i < count; i++) {
    const end = dlp(k + i);
    periods.push({ index: i + 1, start, end });
    start = dueCalendarDays(end, 1);
  }
  return periods;
}

/** Écarts, chevauchements et périodes inversées d'une suite de périodes (dans l'ordre donné). */
export function findPeriodGaps(periods: readonly Pick<M2Period, 'start' | 'end'>[]): M2PeriodGap[] {
  const gaps: M2PeriodGap[] = [];
  periods.forEach((p, i) => {
    parseDate(p.start);
    parseDate(p.end);
    if (p.end < p.start) {
      gaps.push({ index: i + 1, expectedStart: p.start, actualStart: p.start, kind: 'inverted' });
    }
    const prev = periods[i - 1];
    if (!prev) return;
    const expected = dueCalendarDays(prev.end, 1);
    if (p.start > expected) {
      gaps.push({ index: i + 1, expectedStart: expected, actualStart: p.start, kind: 'gap' });
    } else if (p.start < expected) {
      gaps.push({ index: i + 1, expectedStart: expected, actualStart: p.start, kind: 'overlap' });
    }
  });
  return gaps;
}

/**
 * Vérifie qu'une suite de périodes est contiguë, sans chevauchement ni période inversée.
 *
 * @throws {M2PeriodGapError} au moins un écart
 */
export function validateNoGap(periods: readonly Pick<M2Period, 'start' | 'end'>[]): void {
  const gaps = findPeriodGaps(periods);
  if (gaps.length > 0) throw new M2PeriodGapError(gaps);
}

/** Délai de finalisation du RSA selon la durée de la période (70 j, ou 90 j au-delà de 12 mois). */
export function asrFinalizeDays(period: Pick<M2Period, 'start' | 'end'>): number {
  const limit = dueCalendarDays(addMonthsToDate(period.start, 12), -1);
  return period.end > limit ? M2_ASR_FINALIZE_DAYS_LONG_PERIOD : M2_ASR_FINALIZE_DAYS;
}
