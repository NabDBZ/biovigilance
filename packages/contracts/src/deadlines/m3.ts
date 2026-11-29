/**
 * Règles d'échéance de M3 (`M3_veille_bibliographique.md` §6 ; registre
 * `04_registres_transverses.md` §2, lignes 58 à 69) et calculs de fenêtres du §6
 * (`nextWindow`, `coverageGaps`).
 *
 * Chaque règle est construite par {@link m3Rule} à partir du **registre généré**
 * (`RULE_CODE_REGISTRY`) : code, module, statut, forme et base légale en proviennent ; seuls le
 * nombre de jours (valeur par défaut du §6), les rappels, l'escalade et la preuve sont donnés
 * ici. Jours civils, jour 0 = date HE ; aucun report de jour férié (`holidayPolicy: 'none'`).
 *
 * Exclusions :
 * - `M3_LIT_RETENTION_25Y` est une classe de conservation ({@link M3_RETENTION_CLASSES}) ;
 * - la ligne 64 du registre renvoie aux règles de M1 (`M1_HC_SERIOUS_DOMESTIC_ADR_15D`,
 *   `M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D`) : ni déclarées ni planifiées par M3.
 *
 * Variante non représentable (même motif que la demande `2026-11-28-m2-variantes-echeance`) :
 * `M3_LIT_STRATEGY_REVIEW` = 365 j, ou **30 j** après `safety.signal.validated` sur la substance
 * ({@link M3_RULE_VARIANTS}).
 *
 * @packageDocumentation
 */
import type { IsoDate } from '../common.js';
import {
  defineDeadlineRule,
  type DeadlineEvidenceKind,
  type DeadlineReminderDef,
  type DeadlineRuleDef,
  type Recipient,
} from '../deadlines.js';
import type { RetentionClassDef } from '../manifest.js';
import { findRegisteredRule } from '../registry/index.js';

/** Erreur de déclaration d'une règle M3 non conforme au registre. */
export class M3RuleRegistryError extends Error {
  constructor(code: string, problem: string) {
    super(`règle ${code} : ${problem}`);
    this.name = 'M3RuleRegistryError';
  }
}

interface M3RuleSpec {
  days: number;
  evidenceKinds: DeadlineEvidenceKind[];
  reminders?: DeadlineReminderDef[];
  escalation?: { at: string; to: Recipient[] }[];
  taskType?: string;
  /** Variantes de délai déclarées (jours), clé `days_<n>`. */
  variantDays?: readonly number[];
}

/** Construit une règle M3 (`calendar_days`) à partir du registre généré. */
export function m3Rule(code: string, spec: M3RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code) throw new M3RuleRegistryError(code, 'absente du registre 04 §2');
  if (reg.module !== 'm3') throw new M3RuleRegistryError(code, `appartient à ${reg.module}`);
  if (reg.status !== 'active') {
    throw new M3RuleRegistryError(code, `statut « ${reg.status} » au registre`);
  }
  if (reg.shape !== 'calendar_days') {
    throw new M3RuleRegistryError(code, `forme « ${reg.shape ?? 'aucune'} » au registre`);
  }
  const key = code.slice('M3_'.length).toLowerCase();
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm3',
    titleKey: `m3.deadlines.${key}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m3.deadlines.${key}.day0`,
    computation: { kind: 'calendar_days', days: spec.days },
    holidayPolicy: 'none',
    ...(spec.reminders ? { reminders: spec.reminders } : {}),
    ...(spec.escalation ? { escalation: spec.escalation } : {}),
    evidenceKinds: spec.evidenceKinds,
    ...(spec.taskType ? { taskType: spec.taskType } : {}),
    ...(spec.variantDays
      ? {
          variants: spec.variantDays.map((days) => ({
            key: `days_${days}`,
            computation: { kind: 'calendar_days' as const, days },
          })),
        }
      : {}),
  });
}

const owner: Recipient = { owner: true };
const pvHead: Recipient = { role: 'pv_head' };
const before = (offsets: number[]): DeadlineReminderDef[] =>
  offsets.map((n) => ({ offset: n === 0 ? 'P0D' : `P-${n}D`, to: [owner] }));
const STATE: DeadlineEvidenceKind[] = ['entity_state'];
const SIGNED: DeadlineEvidenceKind[] = ['document_signed'];

/** Fréquence de recherche par défaut et maximum sans justification signée (`frequencyDays`). */
export const M3_SEARCH_FREQUENCY_DAYS = { default: 7, maxWithoutJustification: 14 } as const;
/**
 * Variante de `M3_LIT_SEARCH_CYCLE` pour une fréquence de stratégie (1 à 14 j, demande
 * 2026-11-29-m3-montage-api §2) ; `undefined` pour la valeur par défaut (7 j) ou au-delà de
 * 14 j (justification signée : jour 0 décalé, valeur figée par la note de jour 0).
 */
export function m3SearchCycleVariant(frequencyDays: number): string | undefined {
  if (!Number.isInteger(frequencyDays) || frequencyDays === M3_SEARCH_FREQUENCY_DAYS.default) {
    return undefined;
  }
  return frequencyDays >= 1 && frequencyDays <= M3_SEARCH_FREQUENCY_DAYS.maxWithoutJustification
    ? `days_${frequencyDays}`
    : undefined;
}

/** Revue d'une source locale par défaut (`reviewEveryDays`). */
export const M3_LOCAL_SOURCE_REVIEW_DAYS = 30;
/** Revue de stratégie : annuelle, ou 30 j après `safety.signal.validated`. */
export const M3_STRATEGY_REVIEW_DAYS = { default: 365, afterSignalValidated: 30 } as const;
/** Réception visée du texte intégral (interne, à confirmer) ; la règle porte la demande (1 j). */
export const M3_FULLTEXT_RECEIPT_TARGET_DAYS = 5;
/** Délai de création du cas dans M1 : laisse au moins 13 j à M1 sur 15. */
export const M3_CASE_HANDOFF_DAYS = 2;
/** Plafond de résultats d'une requête avant bissection de la fenêtre. */
export const M3_MAX_RESULTS_PER_RUN = 10_000;

/** Règles d'échéance datées de M3 : les 10 lignes actives du registre (§6). */
export const M3_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  m3Rule('M3_LIT_SEARCH_CYCLE', {
    days: M3_SEARCH_FREQUENCY_DAYS.default,
    variantDays: [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14],
    reminders: before([2, 0]),
    escalation: [{ at: 'P1D', to: [pvHead] }],
    evidenceKinds: STATE,
  }),
  m3Rule('M3_LIT_MANUAL_IMPORT', {
    days: 2,
    reminders: before([0]),
    escalation: [{ at: 'P1D', to: [pvHead] }],
    evidenceKinds: STATE,
    taskType: 'm3.manual_import',
  }),
  m3Rule('M3_LIT_L1_SCREEN', {
    days: 3,
    reminders: before([1, 0]),
    escalation: [{ at: 'P0D', to: [pvHead] }],
    evidenceKinds: STATE,
  }),
  /** Demande dans 1 j (J0) ; relance du fournisseur à J+3 ; réception visée à 5 j. */
  m3Rule('M3_LIT_FULLTEXT_REQUEST', {
    days: 1,
    reminders: [
      { offset: 'P0D', to: [owner] },
      { afterDay0: 'P3D', to: [owner] },
    ],
    evidenceKinds: STATE,
  }),
  m3Rule('M3_LIT_L2_REVIEW', { days: 3, reminders: before([1, 0]), evidenceKinds: STATE }),
  /** Escalade immédiate au pv_head à l'échéance (cas à transmettre à M1). */
  m3Rule('M3_LIT_CASE_HANDOFF', {
    days: M3_CASE_HANDOFF_DAYS,
    reminders: before([0]),
    escalation: [{ at: 'P0D', to: [pvHead] }],
    evidenceKinds: STATE,
  }),
  m3Rule('M3_LIT_LOCAL_SOURCE_REVIEW', {
    days: M3_LOCAL_SOURCE_REVIEW_DAYS,
    reminders: before([3, 0]),
    evidenceKinds: STATE,
  }),
  m3Rule('M3_LIT_STRATEGY_REVIEW', {
    days: M3_STRATEGY_REVIEW_DAYS.default,
    reminders: before([30, 7]),
    evidenceKinds: SIGNED,
  }),
  m3Rule('M3_LIT_QC_SAMPLE', { days: 10, reminders: before([3]), evidenceKinds: STATE }),
  m3Rule('M3_LIT_PERIOD_SUMMARY', {
    days: 10,
    reminders: before([3, 0]),
    evidenceKinds: SIGNED,
  }),
];

/** Règle de M3 par code. */
export function m3DeadlineRule(code: string): DeadlineRuleDef | undefined {
  return M3_DEADLINE_RULES.find((r) => r.code === code);
}

/** Règles de M1 citées par le §6 de M3 (ligne 64 du registre) : ni déclarées ni planifiées par M3. */
export const M3_REFERENCED_M1_RULES = [
  'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
  'M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D',
] as const;

/** Variante de délai non représentable (la règle déclarée porte `declared`). */
export const M3_RULE_VARIANTS = [
  {
    rule: 'M3_LIT_STRATEGY_REVIEW',
    attribute: 'afterSignalValidated',
    declared: M3_STRATEGY_REVIEW_DAYS.default,
    values: {
      false: M3_STRATEGY_REVIEW_DAYS.default,
      true: M3_STRATEGY_REVIEW_DAYS.afterSignalValidated,
    },
    unit: 'calendar_days',
  },
] as const;

/** Classes de conservation de M3 (INT-10). */
export const M3_RETENTION_CLASSES: readonly RetentionClassDef[] = [
  {
    code: 'M3_LIT_RETENTION_25Y',
    version: 1,
    titleKey: 'm3.retention.literature_25y.title',
    legalBasis: findRegisteredRule('M3_LIT_RETENTION_25Y')?.legalBasis ?? 'RAD C.01.020',
    trigger: 'created',
    durationYears: 25,
    endAction: 'review',
  },
];

// ───────────────────────────── Fenêtres de recherche (§6) ─────────────────────────────

/** Fenêtre de recherche, bornes incluses (dates civiles HE). */
export interface M3Window {
  windowFrom: IsoDate;
  windowTo: IsoDate;
}

/** Intervalle de dates non couvert, bornes incluses. */
export interface M3Interval {
  from: IsoDate;
  to: IsoDate;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toUtc(d: IsoDate): number {
  if (!DATE_RE.test(d)) throw new RangeError(`date ISO AAAA-MM-JJ attendue : ${d}`);
  const t = Date.parse(`${d}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d) {
    throw new RangeError(`date inexistante : ${d}`);
  }
  return t;
}

const DAY = 86_400_000;
const fromUtc = (t: number): IsoDate => new Date(t).toISOString().slice(0, 10);
/** Date + N jours civils. */
export const addDays = (d: IsoDate, n: number): IsoDate => fromUtc(toUtc(d) + n * DAY);

/**
 * Fenêtre de la prochaine exécution : `windowFrom` = `prev.windowTo` (chevauchement d'un jour,
 * aucune notice perdue) ou `effectiveFrom` de la stratégie ; `windowTo` = `runDate` − 1 j.
 *
 * @throws {RangeError} fenêtre vide (exécution trop tôt)
 */
export function nextWindow(
  prev: { windowTo: IsoDate } | null,
  strategyEffectiveFrom: IsoDate,
  runDate: IsoDate,
): M3Window {
  const windowFrom = prev?.windowTo ?? strategyEffectiveFrom;
  const windowTo = addDays(runDate, -1);
  if (toUtc(windowTo) < toUtc(windowFrom)) {
    throw new RangeError(`fenêtre vide : ${windowFrom} > ${windowTo}`);
  }
  return { windowFrom, windowTo };
}

/**
 * Intervalles de `[from, to]` non couverts par les fenêtres des exécutions `completed`
 * (REQ-M3-001, 008) : le résultat attendu est `[]`.
 */
export function coverageGaps(runs: readonly M3Window[], from: IsoDate, to: IsoDate): M3Interval[] {
  const start = toUtc(from);
  const end = toUtc(to);
  if (end < start) throw new RangeError(`intervalle inversé : ${from} > ${to}`);
  const sorted = runs
    .map((r) => [toUtc(r.windowFrom), toUtc(r.windowTo)] as const)
    .filter(([a, b]) => b >= a)
    .sort((x, y) => x[0] - y[0]);
  const gaps: M3Interval[] = [];
  let cursor = start;
  for (const [a, b] of sorted) {
    if (b < cursor) continue;
    if (a > end) break;
    if (a > cursor) gaps.push({ from: fromUtc(cursor), to: fromUtc(Math.min(a - DAY, end)) });
    cursor = Math.max(cursor, b + DAY);
    if (cursor > end) break;
  }
  if (cursor <= end) gaps.push({ from: fromUtc(cursor), to: fromUtc(end) });
  return gaps;
}

/** Erreur : une fenêtre d'un seul jour dépasse encore le plafond de résultats. */
export class M3WindowSplitError extends Error {
  constructor(public readonly window: M3Window) {
    super(`fenêtre d'un jour (${window.windowFrom}) au-delà du plafond de résultats`);
    this.name = 'M3WindowSplitError';
  }
}

/**
 * Bissection d'une fenêtre dont le nombre de résultats dépasse `max` (10 000 par défaut, limite
 * d'ESearch) : renvoie la fenêtre telle quelle si `count ≤ max`, sinon ses deux moitiés (à
 * recompter et rediviser par l'appelant).
 *
 * @throws {M3WindowSplitError} fenêtre d'un seul jour au-delà du plafond
 */
export function splitWindowIfOver(
  count: number,
  w: M3Window,
  max = M3_MAX_RESULTS_PER_RUN,
): M3Window[] {
  const a = toUtc(w.windowFrom);
  const b = toUtc(w.windowTo);
  if (b < a) throw new RangeError(`fenêtre inversée : ${w.windowFrom} > ${w.windowTo}`);
  if (count <= max) return [w];
  if (a === b) throw new M3WindowSplitError(w);
  const mid = a + Math.floor((b - a) / DAY / 2) * DAY;
  return [
    { windowFrom: w.windowFrom, windowTo: fromUtc(mid) },
    { windowFrom: fromUtc(mid + DAY), windowTo: w.windowTo },
  ];
}
