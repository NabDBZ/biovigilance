/**
 * Petits nombres (lot M8-06, REQ-M8-002) : masquage primaire et complémentaire.
 *
 * - **Primaire** : toute cellule de comptes dont la valeur est comprise entre 1 et `seuil − 1` est
 *   masquée (`« < N »`, valeur `null`) ; pour un rapport ou un taux, la cellule est masquée si son
 *   numérateur (événements comptés) ou son dénominateur est dans cet intervalle. Zéro n'est pas
 *   masqué ; une médiane, une durée ou une somme en CAD n'a pas de comptes sous-jacents.
 * - **Complémentaire** : un groupe additif (cellules d'une même colonne ou d'une même ligne d'une
 *   ventilation) qui ne contient qu'une cellule masquée laisserait déduire sa valeur par
 *   différence avec un total : la plus petite cellule positive restante du groupe est aussi
 *   masquée, jusqu'à stabilité.
 * - **Périmètre** (QO-M8-01, valeurs prudentes) : toujours pour une audience externe et pour un
 *   instantané de comité ; pour `executive_reader` si `m8.small_cell.apply_to_executive`
 *   (défaut vrai) ; pour un usage interne si `m8.small_cell.apply_to_internal` (défaut faux).
 *
 * @packageDocumentation
 */
import {
  M8_SMALL_CELL_THRESHOLD_DEFAULT,
  type M8Audience,
  type M8Expr,
  type M8Unit,
} from '@biovigil/contracts/m8';
import type { Cell, ComputedSeries } from '../metrics/compute.js';

/** Réglages de masquage (`Setting` M0 ; valeurs prudentes par défaut). */
export interface SmallCellSettings {
  threshold: number;
  applyToExecutive: boolean;
  applyToInternal: boolean;
}

/** Réglages prudents (QO-M8-01). */
export const SMALL_CELL_DEFAULTS: SmallCellSettings = {
  threshold: M8_SMALL_CELL_THRESHOLD_DEFAULT,
  applyToExecutive: true,
  applyToInternal: false,
};

/** Seuil valide (entier ≥ 2) ; une valeur invalide revient au seuil prudent. */
export function normalizeThreshold(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2
    ? value
    : M8_SMALL_CELL_THRESHOLD_DEFAULT;
}

/** Contexte d'une divulgation. */
export interface DisclosureContext {
  /** Audience d'un export ou d'un instantané ; absente pour l'écran. */
  audience?: M8Audience;
  /** Instantané destiné à un comité. */
  committee?: boolean;
  /** Le lecteur est `executive_reader` (et rien d'autre de plus permissif). */
  executive?: boolean;
}

/** Le masquage s'applique-t-il ? */
export function smallCellApplies(ctx: DisclosureContext, s: SmallCellSettings): boolean {
  if (ctx.audience === 'external' || ctx.committee) return true;
  if (ctx.executive) return s.applyToExecutive;
  return s.applyToInternal;
}

/** Cellule après divulgation. */
export interface DisclosedCell extends Cell {
  suppressed: boolean;
  /** `« < N »` si masquée. */
  display?: string;
}

/** Série après divulgation. */
export interface DisclosedSeries {
  key: string;
  cells: DisclosedCell[];
}

const COUNT_UNITS: readonly M8Unit[] = ['count'];

const isSmall = (n: number | undefined, threshold: number) =>
  n !== undefined && n >= 1 && n <= threshold - 1;

/** Options de divulgation. */
export interface DiscloseOptions {
  /** Famille additive (ventilation) d'une série, ou `null` : pas de masquage complémentaire. */
  familyOf?: (seriesKey: string) => string | null;
  /** Un total de période est affiché pour chaque série (masquage complémentaire par ligne). */
  periodTotals?: boolean;
}

/** Cellule primaire à masquer ? */
function primary(cell: Cell, unit: M8Unit, threshold: number): boolean {
  if (cell.value === null) return false;
  if (COUNT_UNITS.includes(unit)) return isSmall(cell.value, threshold);
  if (unit === 'ratio' || unit === 'rate_per_1000') {
    return isSmall(cell.numerator, threshold) || isSmall(cell.denominator, threshold);
  }
  return false;
}

/**
 * Applique le masquage primaire et complémentaire à des séries (ventilation additive : les
 * séries d'un même indicateur sont les lignes, les intervalles sont les colonnes).
 */
export function discloseSeries(
  series: readonly ComputedSeries[],
  unit: M8Unit,
  settings: SmallCellSettings,
  apply: boolean,
  options: DiscloseOptions = {},
): DisclosedSeries[] {
  const threshold = normalizeThreshold(settings.threshold);
  const out: DisclosedSeries[] = series.map((s) => ({
    key: s.key,
    cells: s.cells.map((c) => ({ ...c, suppressed: false })),
  }));
  if (!apply) return out;

  for (const s of out) {
    for (const c of s.cells) {
      if (primary(c, unit, threshold)) {
        c.suppressed = true;
      }
    }
  }

  // Masquage complémentaire (comptes seulement : seuls des comptes sont additifs).
  if (COUNT_UNITS.includes(unit)) {
    const cols = Math.max(0, ...out.map((s) => s.cells.length));
    const groups: DisclosedCell[][] = [];
    // Colonnes : séries d'une même famille additive (ventilation) pour un même intervalle.
    const families = new Map<string, DisclosedSeries[]>();
    for (const s of out) {
      const f = options.familyOf?.(s.key) ?? null;
      if (f !== null) families.set(f, [...(families.get(f) ?? []), s]);
    }
    for (const members of families.values()) {
      for (let j = 0; j < cols; j++) {
        groups.push(members.map((s) => s.cells[j]).filter((c): c is DisclosedCell => !!c));
      }
    }
    // Lignes : intervalles d'une série, seulement si un total de période est affiché.
    if (options.periodTotals) groups.push(...out.map((s) => s.cells));
    let changed = true;
    while (changed) {
      changed = false;
      for (const g of groups) {
        const hidden = g.filter((c) => c.suppressed).length;
        if (hidden !== 1) continue;
        const candidates = g
          .filter((c) => !c.suppressed && c.value !== null && c.value > 0)
          .sort((a, b) => (a.value ?? 0) - (b.value ?? 0));
        const next = candidates[0];
        if (next) {
          next.suppressed = true;
          changed = true;
        }
      }
    }
  }

  for (const s of out) {
    for (const c of s.cells) {
      if (c.suppressed) {
        c.value = null;
        delete c.numerator;
        delete c.denominator;
        c.display = `< ${threshold}`;
      }
    }
  }
  return out;
}

/**
 * Familles additives d'un indicateur : les séries d'un `breakdown` (de premier niveau, ou dans un
 * `multi` : préfixe `partie:`) se somment en un total ; les parties d'un `multi` ne sont pas
 * additives entre elles.
 */
export function additiveFamilyOf(expr: M8Expr): (seriesKey: string) => string | null {
  if (expr.op === 'breakdown') return () => 'all';
  if (expr.op === 'multi') {
    const breakdowns = new Set(
      expr.parts.filter((p) => p.expr.op === 'breakdown').map((p) => p.key),
    );
    return (key) => {
      const i = key.indexOf(':');
      return i > 0 && breakdowns.has(key.slice(0, i)) ? key.slice(0, i) : null;
    };
  }
  return () => null;
}

/** Vrai si une série contient au moins une cellule masquée. */
export const hasSuppressed = (s: DisclosedSeries): boolean => s.cells.some((c) => c.suppressed);
