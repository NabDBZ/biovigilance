/**
 * Calcul pur et déterministe des échéances (M0 §6.1 ; `CLAUDE.md` §2 « Horodatage »).
 *
 * - `hours` : `day0At` (tronqué à la minute) + N h, en temps absolu (insensible aux changements
 *   d'heure) ;
 * - `calendar_days` : 23:59:59 HE du jour `day0 + N` (le jour 0 ne compte pas, LI 27(5)) ;
 * - `business_days` : **comptés en jours civils** tant que le flag
 *   `deadlines.business_days.<RULE_CODE>` n'est pas approuvé ; sinon N jours ouvrables (fins de
 *   semaine et jours fériés des calendriers de la règle exclus), 23:59:59 HE ;
 * - `months` : même quantième du mois `day0 + N` (dernier jour du mois s'il n'existe pas),
 *   23:59:59 HE ;
 * - `offset_before` : 23:59:59 HE du jour `day0 − N` (date cible = `day0`) ; si `now` est fourni
 *   et que l'échéance est passée : `dueAt = now` et escalade immédiate ;
 * - `anchor` : `day_of_next_month` (jour D du mois qui suit celui du jour 0) ou `fixed_annual`
 *   (première occurrence du jour D du mois M à compter du jour 0 inclus), 23:59:59 HE, ou à
 *   l'heure locale `atLocalTime` (`HH:MM` HE ; heure inexistante au passage à l'heure avancée :
 *   avancée d'une heure ; heure ambiguë au retour à l'heure normale : première occurrence) ; le
 *   délai court de `day0At` s'il est fourni (sinon de la fin du jour 0) ;
 * - `explicit` : `dueAt` fourni (lettre de l'autorité, REQ-M0-066).
 *
 * Plafond : si `notAfter` est fourni (échéance d'origine), `dueAt = min(échéance calculée,
 * notAfter)`, après report éventuel et après la règle « déjà passée » d'`offset_before`.
 *
 * Rappels : `offset` (relatif à l'échéance), `atFraction` (fraction du délai) et `afterDay0`
 * (jour 0 + N jours à 08:00 HE, ou `day0At` + N h / min ; rappels multiples d'une même règle,
 * éventuellement après l'échéance).
 *
 * Aucun report de fin de semaine ou de jour férié sans `holidayPolicy =
 * 'extend_to_next_business_day'` **et** flag `deadlines.holiday_extension.<RULE_CODE>` approuvé
 * (REQ-M0-065). Le report ne s'applique qu'aux formes exprimées en jours (`calendar_days`,
 * `business_days`, `months`, `anchor`).
 *
 * @packageDocumentation
 */
import {
  businessDaysFlagKey,
  deadlineRuleDefSchema,
  holidayExtensionFlagKey,
  type DeadlineComputationKind,
  type DeadlineComputationResult,
  type DeadlineRuleDef,
  type HolidayCalendar,
  type HolidayProvider,
  type IsoDate,
  type IsoInstant,
  type Recipient,
  type ScheduleInput,
} from '@biovigil/contracts';
import { DeadlineComputationError, UnsupportedRuleShape } from './errors.js';
import { UNSUPPORTED_REGISTRY_RULES, type UnsupportedRegistryRule } from './registry-support.js';
import {
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  addDays,
  addMonths,
  compareDates,
  daysInMonth,
  diffDays,
  endOfTorontoDay,
  formatInstant,
  formatIsoDate,
  isWeekend,
  parseInstant,
  parseIsoDate,
  startOfTorontoDay,
  torontoDateOf,
  torontoWallTimeToEpoch,
  type CivilDate,
} from './time.js';

/** Entrée du calcul (sous-ensemble de `ScheduleInput`). */
export type ComputeInput = Pick<ScheduleInput, 'day0' | 'day0At' | 'dueAt' | 'notAfter'>;

/** Définition d'un niveau d'escalade par défaut. */
export interface EscalationDef {
  at: string;
  to: Recipient[];
  /** Destinataires lus dans un paramètre M0 (ex. `escalation.level3.recipients`). */
  recipientsSetting?: string;
}

/** Options du calcul (toutes facultatives ; les défauts sont les valeurs prudentes). */
export interface ComputeOptions {
  /** Fournisseur unique des jours fériés (INT-09) ; requis si la règle compte des jours fériés. */
  holidays?: HolidayProvider;
  /** Flags approuvés (`deadlines.business_days.*`, `deadlines.holiday_extension.*`). Défaut : aucun. */
  isFlagApproved?: (key: string) => boolean;
  /** Instant de planification (forme `offset_before` : échéance déjà passée). */
  now?: Date;
  /** Rappels par défaut (paramètre `deadlines.default_reminders`). Défaut : J-5, J-2, J0. */
  defaultReminders?: readonly string[];
  /** Rappels par défaut d'une règle courte (moins de 5 jours). Défaut : H-24, H-4. */
  defaultShortReminders?: readonly string[];
  /** Escalade par défaut (M0 §6.1). */
  defaultEscalation?: readonly EscalationDef[];
  /** Règles refusées (défaut : {@link UNSUPPORTED_REGISTRY_RULES}). */
  unsupportedRules?: Readonly<Record<string, UnsupportedRegistryRule>>;
}

/** Rappels par défaut (`01_architecture.md` §5) : J-5, J-2 et J0 à 08:00 HE. */
export const DEFAULT_REMINDER_OFFSETS: readonly string[] = ['P-5D', 'P-2D', 'P0D'];
/** Rappels d'une règle courte (moins de 5 jours) : H-24 et H-4. */
export const DEFAULT_SHORT_REMINDER_OFFSETS: readonly string[] = ['PT-24H', 'PT-4H'];
/** Seuil d'une règle courte. */
export const SHORT_RULE_THRESHOLD_MS = 5 * MS_PER_DAY;
/** Heure murale des rappels exprimés en jours. */
export const REMINDER_HOUR = 8;

/**
 * Escalade par défaut (M0 §6.1) : niveau 1 à J-2 (propriétaire + responsable du module, ex.
 * `pv_head`), niveau 2 à l'échéance (`pv_head` + `qa`), niveau 3 à J+1 (direction, paramètre
 * `escalation.level3.recipients`).
 */
export const DEFAULT_ESCALATION: readonly EscalationDef[] = [
  { at: 'P-2D', to: [{ owner: true }, { role: 'pv_head' }] },
  { at: 'P0D', to: [{ role: 'pv_head' }, { role: 'qa' }] },
  { at: 'P1D', to: [], recipientsSetting: 'escalation.level3.recipients' },
];

/** Rappel calculé. */
export interface ComputedReminder {
  /** Libellé idempotent (`offset_label`) : `J-5`, `J0`, `H-4`, `50%`… */
  label: string;
  at: IsoInstant;
  to: Recipient[];
  source: 'rule' | 'default' | 'default_short';
}

/** Escalade calculée. */
export interface ComputedEscalation {
  level: number;
  label: string;
  at: IsoInstant;
  to: Recipient[];
  recipientsSetting?: string;
}

/** Résultat détaillé du calcul. */
export interface DeadlineComputationDetail extends DeadlineComputationResult {
  rule: string;
  ruleVersion: number;
  /** Échéance avant report et avant la règle « déjà passée » d'`offset_before`. */
  rawDueAt: IsoInstant;
  /** Début du délai (base des fractions et du seuil « règle courte ») ; `null` s'il est inconnu. */
  startAt: IsoInstant | null;
  /** Forme effectivement appliquée (`business_days` sans flag → `calendar_days`). */
  countedAs: DeadlineComputationKind;
  /** Vrai si l'échéance a été reportée au jour ouvrable suivant (flag approuvé). */
  holidayExtended: boolean;
  /** `offset_before` : l'échéance calculée était passée à la planification. */
  overdueAtPlanning: boolean;
  /** L'échéance a été ramenée au plafond `notAfter`. */
  cappedByNotAfter: boolean;
  reminders: ComputedReminder[];
  escalations: ComputedEscalation[];
}

type ParsedOffset = { unit: 'D' | 'H' | 'M'; n: number };

const OFFSET = /^P(?:(-?\d+)D|T(-?\d+)([HM]))$/;

function parseOffset(offset: string): ParsedOffset {
  const m = OFFSET.exec(offset);
  if (!m) {
    throw new DeadlineComputationError('InvalidDeadlineInput', 'deadlines.errors.invalid_offset', {
      offset,
    });
  }
  if (m[1] !== undefined) return { unit: 'D', n: Number(m[1]) };
  return { unit: m[3] as 'H' | 'M', n: Number(m[2]) };
}

function signed(n: number): string {
  return n === 0 ? '0' : n > 0 ? `+${n}` : String(n);
}

/** Libellé d'un décalage : `P-5D` → `J-5`, `PT-4H` → `H-4`, `PT-30M` → `MIN-30`. */
export function offsetLabel(offset: string): string {
  const p = parseOffset(offset);
  const prefix = p.unit === 'D' ? 'J' : p.unit === 'H' ? 'H' : 'MIN';
  return `${prefix}${signed(p.n)}`;
}

/** Libellé d'un rappel depuis le jour 0 : `P5D` → `J0+5`, `PT4H` → `H0+4`, `PT30M` → `MIN0+30`. */
export function day0OffsetLabel(offset: string): string {
  const p = parseOffset(offset);
  const prefix = p.unit === 'D' ? 'J0' : p.unit === 'H' ? 'H0' : 'MIN0';
  return `${prefix}${signed(p.n)}`;
}

/** Libellé d'un rappel en fraction du délai : `0.5` → `50%`. */
export function fractionLabel(fraction: number): string {
  return `${Number((fraction * 100).toFixed(2))}%`;
}

/** Instant visé par un décalage. `zeroDayAtDue` : `P0D` = l'échéance elle-même. */
function offsetInstant(offset: string, dueMs: number, zeroDayAtDue: boolean): number {
  const p = parseOffset(offset);
  if (p.unit === 'H') return dueMs + p.n * MS_PER_HOUR;
  if (p.unit === 'M') return dueMs + p.n * MS_PER_MINUTE;
  if (p.n === 0 && zeroDayAtDue) return dueMs;
  const day = addDays(torontoDateOf(dueMs), p.n);
  const at = torontoWallTimeToEpoch({ ...day, hour: REMINDER_HOUR, minute: 0, second: 0 });
  // Un rappel « au plus tard le jour J » n'est jamais placé après l'échéance.
  return p.n <= 0 ? Math.min(at, dueMs) : at;
}

/**
 * Instant d'un rappel `afterDay0` : jour 0 + N jours à 08:00 HE ; en heures ou minutes, à partir
 * de `day0At` (à défaut, de 00:00 HE du jour 0 : plus tôt, donc prudent).
 */
function afterDay0Instant(offset: string, day0: CivilDate, day0AtMs: number | undefined): number {
  const p = parseOffset(offset);
  if (p.unit === 'D') {
    return torontoWallTimeToEpoch({
      ...addDays(day0, p.n),
      hour: REMINDER_HOUR,
      minute: 0,
      second: 0,
    });
  }
  const base = day0AtMs ?? startOfTorontoDay(day0);
  return base + p.n * (p.unit === 'H' ? MS_PER_HOUR : MS_PER_MINUTE);
}

const LOCAL_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Instant de l'échéance d'un jour : 23:59:59 HE, ou l'heure locale `HH:MM` HE. */
function dueInstantOfDay(d: CivilDate, atLocalTime: string | undefined): number {
  if (atLocalTime === undefined) return endOfTorontoDay(d);
  const m = LOCAL_TIME.exec(atLocalTime);
  /* c8 ignore next 3 */
  if (!m) {
    throw invalid('deadlines.errors.invalid_local_time', { atLocalTime });
  }
  return torontoWallTimeToEpoch({ ...d, hour: Number(m[1]), minute: Number(m[2]), second: 0 });
}

function invalid(i18nKey: string, details: Record<string, string>): DeadlineComputationError {
  return new DeadlineComputationError('InvalidDeadlineInput', i18nKey, details);
}

function requireDate(value: IsoDate, field: string): CivilDate {
  const d = parseIsoDate(value);
  if (!d) throw invalid('deadlines.errors.invalid_date', { field, value });
  return d;
}

function requireInstant(value: IsoInstant, field: string): number {
  const ms = parseInstant(value);
  if (ms === null) throw invalid('deadlines.errors.invalid_instant', { field, value });
  return ms;
}

interface DayContext {
  rule: DeadlineRuleDef;
  calendars: HolidayCalendar[];
  holidays?: HolidayProvider;
}

function requireProvider(ctx: DayContext): HolidayProvider | undefined {
  if (ctx.calendars.length > 0 && !ctx.holidays) {
    throw new DeadlineComputationError(
      'HolidayCalendarRequired',
      'deadlines.errors.holiday_calendar_required',
      { rule: ctx.rule.code, calendars: ctx.calendars },
    );
  }
  return ctx.holidays;
}

function isBusinessDay(d: CivilDate, ctx: DayContext, provider: HolidayProvider | undefined) {
  if (isWeekend(d)) return false;
  return !(ctx.calendars.length > 0 && provider?.isHoliday(formatIsoDate(d), ctx.calendars));
}

function addBusinessDays(day0: CivilDate, n: number, ctx: DayContext): CivilDate {
  const provider = requireProvider(ctx);
  let d = day0;
  let counted = 0;
  while (counted < n) {
    d = addDays(d, 1);
    if (isBusinessDay(d, ctx, provider)) counted += 1;
  }
  return d;
}

function nextBusinessDayOnOrAfter(d: CivilDate, ctx: DayContext): CivilDate {
  const provider = requireProvider(ctx);
  let cur = d;
  while (!isBusinessDay(cur, ctx, provider)) cur = addDays(cur, 1);
  return cur;
}

function anchorDate(rule: DeadlineRuleDef, day0: CivilDate): CivilDate {
  const c = rule.computation;
  /* c8 ignore next */
  if (c.kind !== 'anchor') throw new Error('unreachable');
  if (c.anchor === 'day_of_next_month') {
    const next = addMonths({ ...day0, day: 1 }, 1);
    if (c.day > daysInMonth(next.year, next.month)) {
      throw new UnsupportedRuleShape({
        rule: rule.code,
        shape: 'anchor.day_of_next_month',
        reason: `le jour ${c.day} n'existe pas en ${formatIsoDate(next).slice(0, 7)}`,
      });
    }
    return { ...next, day: c.day };
  }
  if (c.month === undefined) {
    throw new UnsupportedRuleShape({
      rule: rule.code,
      shape: 'anchor.fixed_annual',
      reason: 'mois absent',
    });
  }
  const month = c.month;
  // Le 29 février (et tout quantième inexistant) n'est pas annuel : pas de sémantique inventée.
  if (c.day > daysInMonth(2001, month)) {
    throw new UnsupportedRuleShape({
      rule: rule.code,
      shape: 'anchor.fixed_annual',
      reason: `le ${c.day}/${month} n'existe pas chaque année`,
    });
  }
  const sameYear = { year: day0.year, month, day: c.day };
  return compareDates(sameYear, day0) >= 0 ? sameYear : { ...sameYear, year: day0.year + 1 };
}

const DAY_SHAPES = new Set<DeadlineComputationKind>([
  'calendar_days',
  'business_days',
  'months',
  'anchor',
]);

/**
 * Calcule l'échéance, les rappels et l'escalade d'une règle (fonction pure : même entrée, même
 * sortie ; aucune lecture de l'horloge ni du fuseau de la machine).
 *
 * @throws {UnsupportedRuleShape} forme non représentable (ex. QO-86)
 * @throws {DeadlineComputationError} entrée invalide, `day0At` ou `dueAt` manquant, calendrier
 *   de jours fériés manquant
 */
export function computeDetailed(
  rule: DeadlineRuleDef,
  input: ComputeInput,
  options: ComputeOptions = {},
): DeadlineComputationDetail {
  const parsedRule = deadlineRuleDefSchema.safeParse(rule);
  if (!parsedRule.success) {
    throw new DeadlineComputationError('InvalidDeadlineInput', 'deadlines.errors.invalid_rule', {
      rule: typeof rule?.code === 'string' ? rule.code : '',
      issues: parsedRule.error.issues.map((i) => i.path.join('.')),
    });
  }
  const unsupported = (options.unsupportedRules ?? UNSUPPORTED_REGISTRY_RULES)[rule.code];
  if (unsupported) {
    throw new UnsupportedRuleShape({
      rule: rule.code,
      shape: unsupported.shape,
      reason: unsupported.reason,
      question: unsupported.question,
    });
  }

  const flag = options.isFlagApproved ?? (() => false);
  const day0 = requireDate(input.day0, 'day0');
  const day0AtMs =
    input.day0At === undefined
      ? undefined
      : Math.floor(requireInstant(input.day0At, 'day0At') / MS_PER_MINUTE) * MS_PER_MINUTE;
  if (day0AtMs !== undefined && compareDates(torontoDateOf(day0AtMs), day0) !== 0) {
    throw invalid('deadlines.errors.day0_mismatch', {
      day0: input.day0,
      day0At: input.day0At as string,
    });
  }
  const ctx: DayContext = {
    rule,
    calendars: rule.holidayCalendars ?? [],
    ...(options.holidays ? { holidays: options.holidays } : {}),
  };
  const endOfDay0 = startOfTorontoDay(addDays(day0, 1));
  const c = rule.computation;

  let countedAs: DeadlineComputationKind = c.kind;
  let dueDate: CivilDate | undefined;
  let dueMs = Number.NaN;
  let startMs: number | null = endOfDay0;

  switch (c.kind) {
    case 'hours': {
      if (day0AtMs === undefined) {
        throw new DeadlineComputationError('Day0AtRequired', 'deadlines.errors.day0_at_required', {
          rule: rule.code,
        });
      }
      startMs = day0AtMs;
      dueMs = day0AtMs + c.hours * MS_PER_HOUR;
      break;
    }
    case 'calendar_days':
      dueDate = addDays(day0, c.days);
      break;
    case 'business_days':
      if (flag(businessDaysFlagKey(rule.code))) {
        dueDate = addBusinessDays(day0, c.days, ctx);
      } else {
        countedAs = 'calendar_days';
        dueDate = addDays(day0, c.days);
      }
      break;
    case 'months':
      dueDate = addMonths(day0, c.months);
      break;
    case 'offset_before':
      dueDate = c.unit === 'calendar_days' ? addDays(day0, -c.amount) : addMonths(day0, -c.amount);
      startMs = options.now ? options.now.getTime() : null;
      break;
    case 'anchor':
      dueDate = anchorDate(rule, day0);
      // Le jour 0 d'une ancre est une date de référence (ex. « dernier jour du mois, 00 h 00 ») :
      // si l'instant `day0At` est fourni, le délai court à partir de cet instant.
      if (day0AtMs !== undefined) startMs = day0AtMs;
      break;
    case 'explicit': {
      if (input.dueAt === undefined) {
        throw new DeadlineComputationError('DueAtRequired', 'deadlines.errors.due_at_required', {
          rule: rule.code,
        });
      }
      dueMs = Math.floor(requireInstant(input.dueAt, 'dueAt') / 1000) * 1000;
      break;
    }
  }

  const atLocalTime = c.kind === 'anchor' ? c.atLocalTime : undefined;
  let holidayExtended = false;
  let rawDueMs = dueMs;
  if (dueDate) {
    rawDueMs = dueInstantOfDay(dueDate, atLocalTime);
    if (
      DAY_SHAPES.has(c.kind) &&
      rule.holidayPolicy === 'extend_to_next_business_day' &&
      flag(holidayExtensionFlagKey(rule.code))
    ) {
      const extended = nextBusinessDayOnOrAfter(dueDate, ctx);
      holidayExtended = compareDates(extended, dueDate) !== 0;
      dueDate = extended;
    }
    dueMs = dueInstantOfDay(dueDate, atLocalTime);
  }
  let finalDueMs = dueMs;
  let overdueAtPlanning = false;
  if (c.kind === 'offset_before' && options.now && rawDueMs < options.now.getTime()) {
    overdueAtPlanning = true;
    finalDueMs = Math.floor(options.now.getTime() / 1000) * 1000;
    startMs = null;
  }
  let cappedByNotAfter = false;
  if (input.notAfter !== undefined) {
    const capMs = Math.floor(requireInstant(input.notAfter, 'notAfter') / 1000) * 1000;
    if (capMs < finalDueMs) {
      cappedByNotAfter = true;
      finalDueMs = capMs;
    }
  }
  if (startMs !== null && startMs >= finalDueMs) startMs = null;

  // Règle courte (moins de 5 jours) : comptée en jours civils pour les formes en jours (la durée
  // absolue varie d'une heure aux changements d'heure), en durée sinon (et après plafond).
  const short =
    dueDate && c.kind !== 'offset_before' && !cappedByNotAfter
      ? diffDays(day0, dueDate) < 5
      : startMs !== null && finalDueMs - startMs < SHORT_RULE_THRESHOLD_MS;
  const reminders = overdueAtPlanning
    ? []
    : buildReminders(rule, finalDueMs, startMs, short, options, { day0, day0AtMs });
  const escalations = buildEscalations(rule, finalDueMs, options, overdueAtPlanning);

  return {
    rule: rule.code,
    ruleVersion: rule.version,
    dueAt: formatInstant(finalDueMs),
    rawDueAt: formatInstant(rawDueMs),
    startAt: startMs === null ? null : formatInstant(startMs),
    countedAs,
    holidayExtended,
    overdueAtPlanning,
    cappedByNotAfter,
    reminders,
    escalations,
  };
}

function buildReminders(
  rule: DeadlineRuleDef,
  dueMs: number,
  startMs: number | null,
  short: boolean,
  options: ComputeOptions,
  origin: { day0: CivilDate; day0AtMs: number | undefined },
): ComputedReminder[] {
  const out: { label: string; ms: number; to: Recipient[]; source: ComputedReminder['source'] }[] =
    [];
  if (rule.reminders) {
    for (const r of rule.reminders) {
      if ('afterDay0' in r) {
        out.push({
          label: day0OffsetLabel(r.afterDay0),
          ms: afterDay0Instant(r.afterDay0, origin.day0, origin.day0AtMs),
          to: r.to,
          source: 'rule',
        });
      } else if ('atFraction' in r) {
        if (startMs === null) continue;
        out.push({
          label: fractionLabel(r.atFraction),
          ms: startMs + Math.floor((dueMs - startMs) * r.atFraction),
          to: r.to,
          source: 'rule',
        });
      } else {
        out.push({
          label: offsetLabel(r.offset),
          ms: offsetInstant(r.offset, dueMs, false),
          to: r.to,
          source: 'rule',
        });
      }
    }
  } else {
    const offsets = short
      ? (options.defaultShortReminders ?? DEFAULT_SHORT_REMINDER_OFFSETS)
      : (options.defaultReminders ?? DEFAULT_REMINDER_OFFSETS);
    for (const offset of offsets) {
      out.push({
        label: offsetLabel(offset),
        ms: offsetInstant(offset, dueMs, false),
        to: [{ owner: true }],
        source: short ? 'default_short' : 'default',
      });
    }
  }
  const seen = new Set<string>();
  return out
    .filter((r) => startMs === null || r.ms > startMs)
    .sort((a, b) => a.ms - b.ms || a.label.localeCompare(b.label))
    .filter((r) => (seen.has(r.label) ? false : (seen.add(r.label), true)))
    .map((r) => ({ label: r.label, at: formatInstant(r.ms), to: r.to, source: r.source }));
}

function buildEscalations(
  rule: DeadlineRuleDef,
  dueMs: number,
  options: ComputeOptions,
  immediate: boolean,
): ComputedEscalation[] {
  const defs: readonly EscalationDef[] =
    rule.escalation ?? options.defaultEscalation ?? DEFAULT_ESCALATION;
  return defs.map((e, i) => {
    const ms = offsetInstant(e.at, dueMs, true);
    return {
      level: i + 1,
      label: offsetLabel(e.at),
      // Échéance déjà passée à la planification : escalade immédiate (au plus tôt l'échéance).
      at: formatInstant(immediate ? Math.max(ms, dueMs) : ms),
      to: e.to,
      ...(e.recipientsSetting ? { recipientsSetting: e.recipientsSetting } : {}),
    };
  });
}

/**
 * Calcul conforme au contrat (`DeadlineService.compute`, `DeadlineComputationResult` strict) :
 * échéance et rappels `{label, at}` seulement.
 */
export function compute(
  rule: DeadlineRuleDef,
  input: ComputeInput,
  options: ComputeOptions = {},
): DeadlineComputationResult {
  const detail = computeDetailed(rule, input, options);
  return {
    dueAt: detail.dueAt,
    reminders: detail.reminders.map((r) => ({ label: r.label, at: r.at })),
  };
}

/**
 * Adaptateur à la signature exacte de `DeadlineService.compute(rule, input, calendar?)` : les
 * flags ne sont pas lus (aucun flag approuvé : valeurs prudentes).
 */
export function computeWithCalendar(
  rule: DeadlineRuleDef,
  input: ComputeInput,
  calendar?: HolidayProvider,
): DeadlineComputationResult {
  return compute(rule, input, calendar ? { holidays: calendar } : {});
}
