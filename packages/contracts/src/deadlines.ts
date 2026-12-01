/**
 * Moteur d'échéances réglementaires (M0 §6.1, §7.1.6 ; implémentation `packages/deadlines`).
 *
 * Chaque module déclare ses règles dans `packages/contracts/src/deadlines/<m>.ts` (type
 * {@link DeadlineRuleDef}) ; le code porte le préfixe du module (`CORE_`, `M1_` … `M7_`) et
 * figure au registre `04_registres_transverses.md` §2. Aucune règle de module n'est codée dans
 * `packages/deadlines`.
 *
 * Sémantique : le jour 0 est une date locale (America/Toronto) ; `calendar_days` = 23:59:59 HE
 * du jour `day0 + N` (le jour 0 ne compte pas) ; `hours` = `day0At + N h` ; `months` = même
 * quantième (dernier jour du mois s'il n'existe pas) ; `anchor` = 23:59:59 HE du jour ancré, ou
 * l'heure locale `atLocalTime` ; aucun report de fin de semaine ou de jour férié sans flag
 * `deadlines.holiday_extension.<RULE_CODE>` approuvé. `ScheduleInput.notAfter` plafonne
 * l'échéance (échéance d'origine).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  entityRefSchema,
  isoDateSchema,
  isoInstantSchema,
  moduleCodeSchema,
  uuidSchema,
  type EntityRef,
  type IsoDate,
  type IsoInstant,
  type ModuleCode,
  type Page,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type UUID,
} from './common.js';
import {
  deadlineStatusSchema,
  holidayCalendarSchema,
  type DeadlineStatus,
  type HolidayCalendar,
} from './enums.js';
import { BiovigilError } from './errors.js';

/**
 * Formes de calcul d'une échéance (M0 §6.1 ; DC-M2-02 et M4-00 : `business_days` et
 * `offset_before`).
 */
export const DEADLINE_COMPUTATION_KINDS = [
  'hours',
  'calendar_days',
  'business_days',
  'months',
  'offset_before',
  'anchor',
  'explicit',
] as const;
/** Forme de calcul d'une échéance. */
export type DeadlineComputationKind = (typeof DEADLINE_COMPUTATION_KINDS)[number];

/** Forme de calcul d'une échéance (union discriminée par `kind`). */
export type DeadlineComputation =
  | { kind: 'calendar_days'; days: number }
  | { kind: 'hours'; hours: number }
  | { kind: 'months'; months: number }
  /**
   * N jours ouvrables. **Défaut prudent** : comptés en jours civils tant que le flag
   * `deadlines.business_days.<RULE_CODE>` n'est pas approuvé (DC-M2-02, M4-00).
   */
  | { kind: 'business_days'; days: number }
  /**
   * « Au moins N avant » la date cible fournie comme `day0` : échéance = 23:59:59 HE du jour
   * `day0 − N`. Si elle est déjà passée à la planification : `dueAt = maintenant` + escalade.
   */
  | { kind: 'offset_before'; amount: number; unit: 'calendar_days' | 'months' }
  /**
   * Jour ancré : `day_of_next_month` (jour `day` du mois qui suit celui du jour 0) ou
   * `fixed_annual` (première occurrence du `day`/`month` à compter du jour 0 inclus). Échéance à
   * 23:59:59 HE, ou à l'heure locale `atLocalTime` (`HH:MM`, America/Toronto ; QO-86).
   */
  | {
      kind: 'anchor';
      anchor: 'day_of_next_month' | 'fixed_annual';
      day: number;
      month?: number;
      atLocalTime?: LocalTime;
    }
  /** Échéance fixée par l'autorité (`dueAt` fourni à la planification) : `fixedDueAt` de DC-M2-02. */
  | { kind: 'explicit' };

const positiveInt = z.number().int().positive();

/** Heure locale `HH:MM` (America/Toronto, 24 h ; format {@link LOCAL_TIME_PATTERN}). */
export type LocalTime = string;

/** Format d'une heure locale `HH:MM` (00:00 à 23:59). */
export const LOCAL_TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Schéma d'une {@link LocalTime}. */
export const localTimeSchema = z.string().regex(LOCAL_TIME_PATTERN, 'heure locale HH:MM attendue');

/** Schéma d'une {@link DeadlineComputation}. */
export const deadlineComputationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('calendar_days'), days: positiveInt }).strict(),
  z.object({ kind: z.literal('hours'), hours: positiveInt }).strict(),
  z.object({ kind: z.literal('months'), months: positiveInt }).strict(),
  z.object({ kind: z.literal('business_days'), days: positiveInt }).strict(),
  z
    .object({
      kind: z.literal('offset_before'),
      amount: positiveInt,
      unit: z.enum(['calendar_days', 'months']),
    })
    .strict(),
  z
    .object({
      kind: z.literal('anchor'),
      anchor: z.enum(['day_of_next_month', 'fixed_annual']),
      day: z.number().int().min(1).max(31),
      month: z.number().int().min(1).max(12).optional(),
      atLocalTime: localTimeSchema.optional(),
    })
    .strict(),
  z.object({ kind: z.literal('explicit') }).strict(),
]);

/**
 * Destinataire d'un rappel ou d'une escalade. `oncall` désigne une liste d'astreinte tenue dans
 * un paramètre M0 (ex. `m4.oncall.rsd` ; M4-00 (b)).
 */
export type Recipient = { role: string } | { owner: true } | { userId: UUID } | { oncall: string };

/** Schéma d'un {@link Recipient}. */
export const recipientSchema = z.union([
  z.object({ role: z.string().regex(/^[a-z][a-z0-9_]*$/) }).strict(),
  z.object({ owner: z.literal(true) }).strict(),
  z.object({ userId: uuidSchema }).strict(),
  z.object({ oncall: z.string().regex(/^(core|m[1-8])\.[a-z0-9_.]+$/) }).strict(),
]);

/** Décalage relatif à l'échéance : `P-5D`, `PT-4H`, `P0D`, `P1D`… */
export const deadlineOffsetSchema = z
  .string()
  .regex(/^P(?:-?\d+D|T-?\d+[HM])$/, 'décalage ISO 8601 signé attendu (ex. P-5D, PT-4H, P0D)');

/** Décalage strictement positif depuis le jour 0 : `P5D`, `PT4H`, `PT30M`. */
export const day0OffsetSchema = z
  .string()
  .regex(/^P(?:[1-9]\d*D|T[1-9]\d*[HM])$/, 'décalage positif attendu (ex. P5D, PT4H)');

/**
 * Rappel planifié :
 * - `offset` : décalage relatif à l'échéance (`P-5D`, `PT-4H`, `P0D`) ;
 * - `atFraction` : **fraction du délai** écoulé (`0.5`, `0.75` ; M4-00 (b)) ;
 * - `afterDay0` : décalage depuis le jour 0 (`P5D` = jour 0 + 5 à 08:00 HE ; `PT4H` = `day0At`
 *   + 4 h). Sert aux **rappels multiples** d'une même règle, ex. relances successives à J+5 et
 *   J+10 d'une règle de 2 jours (M0-59b) ; un tel rappel peut suivre l'échéance.
 */
export type DeadlineReminderDef = (
  | { offset: string }
  | { atFraction: number }
  | { afterDay0: string }
) & {
  to: Recipient[];
};

/** Schéma d'un rappel. */
export const deadlineReminderDefSchema = z.union([
  z.object({ offset: deadlineOffsetSchema, to: z.array(recipientSchema).min(1) }).strict(),
  z.object({ afterDay0: day0OffsetSchema, to: z.array(recipientSchema).min(1) }).strict(),
  z
    .object({
      atFraction: z.number().gt(0).lt(1),
      to: z.array(recipientSchema).min(1),
    })
    .strict(),
]);

/** Nature de la preuve de respect d'une échéance (`markMet`). */
export const DEADLINE_EVIDENCE_KINDS = [
  'submission_ack',
  'document_signed',
  'entity_state',
  'manual_with_document',
] as const;
/** Nature de la preuve de respect. */
export type DeadlineEvidenceKind = (typeof DEADLINE_EVIDENCE_KINDS)[number];
/** Schéma d'un {@link DeadlineEvidenceKind}. */
export const deadlineEvidenceKindSchema = z.enum(DEADLINE_EVIDENCE_KINDS);

/** Politique de report en cas de jour férié (défaut prudent : `none`). */
export const HOLIDAY_POLICIES = ['none', 'extend_to_next_business_day'] as const;
/** Politique de report. */
export type HolidayPolicy = (typeof HOLIDAY_POLICIES)[number];

/** Format d'un code de règle : `CORE_…` (M0) ou `M<n>_…`, en majuscules. */
export const RULE_CODE_PATTERN = /^(CORE|M[1-8])_[A-Z0-9_]+$/;

/** Préfixe obligatoire du code de règle d'un module (`CORE_` pour M0). */
export function ruleCodePrefixFor(module: ModuleCode): string {
  return module === 'm0' ? 'CORE_' : `${module.toUpperCase()}_`;
}

/** Définition d'une règle d'échéance, déclarée par son module propriétaire. */
export interface DeadlineRuleDef {
  /** Ex. `M1_HC_SERIOUS_DOMESTIC_ADR_15D` (déclaré par M1). */
  code: string;
  version: number;
  module: ModuleCode;
  /** Clé i18n du titre. */
  titleKey: string;
  /** Ex. `RAD C.01.017`. */
  legalBasis: string;
  /** Clé i18n de la définition du jour 0. */
  day0DefinitionKey: string;
  computation: DeadlineComputation;
  /** Défaut `none` ; l'extension est soumise au flag `deadlines.holiday_extension.<RULE_CODE>`. */
  holidayPolicy: HolidayPolicy;
  holidayCalendars?: HolidayCalendar[];
  /** Défaut : J-5, J-2, J0 à 08:00 HE. */
  reminders?: DeadlineReminderDef[];
  escalation?: { at: string; to: Recipient[] }[];
  evidenceKinds: DeadlineEvidenceKind[];
  /** Tâche créée automatiquement. */
  taskType?: string;
  /**
   * Variantes déclarées de la valeur du délai selon un attribut de l'entité (ex. fréquence d'une
   * stratégie de M3). Même forme (`kind`) que `computation` ; choisie par `ScheduleInput.variant`,
   * auditée à la planification et figée dans l'instantané de la règle. Aucune valeur libre.
   */
  variants?: { key: string; computation: DeadlineComputation }[];
}

/** Schéma d'une {@link DeadlineRuleDef} (contrôle du préfixe du code selon le module). */
export const deadlineRuleDefSchema = z
  .object({
    code: z.string().regex(RULE_CODE_PATTERN, 'RULE_CODE invalide'),
    version: positiveInt,
    module: moduleCodeSchema,
    titleKey: z.string().min(1),
    legalBasis: z.string().min(1),
    day0DefinitionKey: z.string().min(1),
    computation: deadlineComputationSchema,
    holidayPolicy: z.enum(HOLIDAY_POLICIES),
    holidayCalendars: z.array(holidayCalendarSchema).optional(),
    reminders: z.array(deadlineReminderDefSchema).optional(),
    escalation: z
      .array(z.object({ at: deadlineOffsetSchema, to: z.array(recipientSchema).min(1) }).strict())
      .optional(),
    evidenceKinds: z.array(deadlineEvidenceKindSchema).min(1),
    taskType: z.string().min(1).optional(),
    variants: z
      .array(
        z
          .object({
            key: z.string().regex(/^[a-z0-9_]{1,40}$/),
            computation: deadlineComputationSchema,
          })
          .strict(),
      )
      .min(1)
      .optional(),
  })
  .strict()
  .refine((r) => r.code.startsWith(ruleCodePrefixFor(r.module)), {
    message: 'le RULE_CODE doit porter le préfixe de son module',
    path: ['code'],
  })
  .refine((r) => (r.variants ?? []).every((v) => v.computation.kind === r.computation.kind), {
    message: 'une variante garde la forme de calcul de la règle',
    path: ['variants'],
  })
  .refine((r) => new Set((r.variants ?? []).map((v) => v.key)).size === (r.variants ?? []).length, {
    message: 'clés de variantes en double',
    path: ['variants'],
  });

/**
 * Règle effective d'une planification : la variante demandée remplace `computation` (règle
 * inchangée sinon). Variante inconnue : `VALIDATION` (jamais de repli silencieux).
 */
export function resolveRuleVariant(rule: DeadlineRuleDef, variant?: string): DeadlineRuleDef {
  if (variant === undefined) return rule;
  const v = rule.variants?.find((x) => x.key === variant);
  if (!v) {
    throw new BiovigilError('VALIDATION', 'errors.deadlines.unknown_variant', {
      rule: rule.code,
      variant,
    });
  }
  return { ...rule, computation: v.computation };
}

/** Aide à la déclaration d'une règle : valide la définition et la renvoie telle quelle. */
export function defineDeadlineRule<T extends DeadlineRuleDef>(rule: T): T {
  deadlineRuleDefSchema.parse(rule);
  return rule;
}

/** Entrée de `DeadlineService.schedule`. */
export interface ScheduleInput {
  rule: string;
  entity: EntityRef;
  day0: IsoDate;
  day0At?: IsoInstant;
  /**
   * Forme `explicit` : échéance fixée par l'autorité, ou délai propre à une entente (valeur
   * justifiée dans `day0Evidence` et auditée à la planification ; décision M1-contrats §4).
   */
  dueAt?: IsoInstant;
  /**
   * Plafond : l'échéance calculée ne dépasse jamais cet instant (ex. échéance réglementaire
   * d'origine d'une resoumission ; décision M1-contrats §4).
   */
  notAfter?: IsoInstant;
  day0Evidence?: { documentId?: UUID; note?: string };
  owner?: { userId?: UUID; role?: string };
  /** Variante déclarée de la règle (`DeadlineRuleDef.variants`). */
  variant?: string;
}

/** Schéma d'un {@link ScheduleInput}. */
export const scheduleInputSchema = z
  .object({
    rule: z.string().regex(RULE_CODE_PATTERN),
    entity: entityRefSchema,
    day0: isoDateSchema,
    day0At: isoInstantSchema.optional(),
    dueAt: isoInstantSchema.optional(),
    notAfter: isoInstantSchema.optional(),
    day0Evidence: z
      .object({ documentId: uuidSchema.optional(), note: z.string().max(2000).optional() })
      .strict()
      .optional(),
    owner: z
      .object({ userId: uuidSchema.optional(), role: z.string().optional() })
      .strict()
      .optional(),
    variant: z
      .string()
      .regex(/^[a-z0-9_]{1,40}$/)
      .optional(),
  })
  .strict();

/** Vue d'une échéance. */
export interface DeadlineView {
  id: UUID;
  rule: string;
  ruleVersion: number;
  entity: EntityRef;
  day0: IsoDate;
  dueAt: IsoInstant;
  status: DeadlineStatus;
  metAt?: IsoInstant;
  lateByMinutes?: number;
  escalationLevel: number;
  parentDeadlineId?: UUID;
}

/** Schéma d'une {@link DeadlineView}. */
export const deadlineViewSchema = z
  .object({
    id: uuidSchema,
    rule: z.string(),
    ruleVersion: positiveInt,
    entity: entityRefSchema,
    day0: isoDateSchema,
    dueAt: isoInstantSchema,
    status: deadlineStatusSchema,
    metAt: isoInstantSchema.optional(),
    lateByMinutes: z.number().int().nonnegative().optional(),
    escalationLevel: z.number().int().nonnegative(),
    parentDeadlineId: uuidSchema.optional(),
  })
  .strict();

/**
 * Preuve de respect fournie à `markMet` (INT-03). Le module propriétaire appelle `markMet` après
 * la preuve (ex. `submission.receipt.confirmed`) : `metAt` porte l'instant **de la preuve**, pas
 * celui de l'appel.
 */
export interface DeadlineMetEvidence {
  kind: DeadlineEvidenceKind;
  ref: string;
  documentId?: UUID;
  /**
   * Instant de la preuve : réception officielle par Santé Canada (`hcOfficialReceiptAt`), ou
   * horodatage prouvé de l'envoi pour un canal sans accusé (INT-03). Défaut : instant de l'appel.
   * Refusé s'il est futur ou antérieur au début du jour 0 (America/Toronto) ; `lateByMinutes` est
   * calculé sur cet instant.
   */
  metAt?: IsoInstant;
}

/** Schéma d'une {@link DeadlineMetEvidence}. */
export const deadlineMetEvidenceSchema = z
  .object({
    kind: deadlineEvidenceKindSchema,
    ref: z.string().trim().min(1).max(500),
    documentId: uuidSchema.optional(),
    metAt: isoInstantSchema.optional(),
  })
  .strict();

/** Résultat du calcul pur d'une échéance. */
export interface DeadlineComputationResult {
  dueAt: IsoInstant;
  reminders: { label: string; at: IsoInstant }[];
}

/** Schéma d'un {@link DeadlineComputationResult}. */
export const deadlineComputationResultSchema = z
  .object({
    dueAt: isoInstantSchema,
    reminders: z.array(z.object({ label: z.string(), at: isoInstantSchema }).strict()),
  })
  .strict();

/** Fournisseur unique des jours ouvrables et fériés (INT-09). */
export interface HolidayProvider {
  isHoliday(date: IsoDate, calendars: HolidayCalendar[]): boolean;
  nextBusinessDay(date: IsoDate, calendars: HolidayCalendar[]): IsoDate;
}

/** Horloge injectable (`FakeClock` dans les tests). */
export interface Clock {
  now(): Date;
}

/** Filtre de consultation des échéances. */
export interface DeadlineQuery {
  status?: DeadlineStatus[];
  dueBefore?: IsoInstant;
  module?: ModuleCode;
  ownerUserId?: UUID;
  /** Code de la règle (ex. `CORE_SIGNATURE_STEP`). */
  rule?: string;
  /** Entité de l'échéance (type, et identifiant) ; son module est celui de la règle. */
  entityType?: string;
  entityId?: UUID;
}

/** Service d'échéances. */
export interface DeadlineService {
  /** Fonction pure, sans effet de bord : utilisée aussi pour l'aperçu à l'écran. */
  compute(
    rule: DeadlineRuleDef,
    input: Pick<ScheduleInput, 'day0' | 'day0At' | 'dueAt' | 'notAfter'>,
    calendar?: HolidayProvider,
  ): DeadlineComputationResult;
  /** Idempotent sur (rule, entity, day0). */
  schedule(ctx: RequestContext & { tx: TxClient }, input: ScheduleInput): Promise<DeadlineView>;
  /** Appelé par le module propriétaire de l'échéance seulement (INT-03). */
  markMet(
    ctx: RequestContext & { tx: TxClient },
    id: UUID,
    evidence: DeadlineMetEvidence,
  ): Promise<DeadlineView>;
  waive(
    ctx: RequestContext & { tx: TxClient },
    id: UUID,
    justification: string,
    signatureId: UUID,
  ): Promise<DeadlineView>;
  /** Met l'échéance à `superseded` et crée l'enfant (`parentDeadlineId`) (REQ-M0-064). */
  restart(
    ctx: RequestContext & { tx: TxClient },
    id: UUID,
    newDay0: IsoDate,
    reason: string,
  ): Promise<DeadlineView>;
  listForEntity(entity: EntityRef): Promise<DeadlineView[]>;
  query(ctx: RequestContext, filter: DeadlineQuery, page: PageRequest): Promise<Page<DeadlineView>>;
}
