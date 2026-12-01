/**
 * Expression machine d'un indicateur de M8 (`m8_metric_definition.formula.machine`, §5) et faits
 * consommés par le moteur pur `compute()` (`apps/api/src/m8-stats/metrics/**`).
 *
 * Un **fait** est une ligne sans PII : un type (`m1.cases`, `m0.deadlines`, `ev.safety.…`,
 * `state.signal`), une date civile HE `at` (et une fin `until` facultative), des dimensions, un
 * compte et une somme facultative. Les faits lus par les API d'agrégats portent `pulledDay`
 * (jour de la lecture) : les opérations datées n'utilisent que la dernière lecture à `asOf`, les
 * opérations « à date » (`latest`) la dernière lecture à la fin de chaque intervalle.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema } from '../common.js';
import { aggregateDimValueSchema, type AggregateDimValue } from './aggregates.js';

/** Fait consommé par le moteur. */
export interface M8Fact {
  kind: string;
  at: string;
  until?: string | null;
  dims: Record<string, AggregateDimValue>;
  count: number;
  sum?: number;
  /** Jour de la lecture d'agrégats (absent pour les faits d'événements et d'états). */
  pulledDay?: string;
}

/** Schéma d'un {@link M8Fact}. */
export const m8FactSchema = z
  .object({
    kind: z.string().regex(/^[a-z0-9]+(?:\.[a-z0-9_]+)+$/),
    at: isoDateSchema,
    until: isoDateSchema.nullable().optional(),
    dims: z.record(z.string(), aggregateDimValueSchema),
    count: z.number().int().nonnegative(),
    sum: z.number().optional(),
    pulledDay: isoDateSchema.optional(),
  })
  .strict();

/** Condition sur une dimension. */
export type M8Condition =
  | string
  | number
  | boolean
  | null
  | { in: (string | number | boolean | null)[] }
  | { ne: string | number | boolean | null }
  | { nonEmpty: true }
  | { notNull: true };

/** Conditions (toutes vraies). */
export type M8Where = Record<string, M8Condition>;

/** Expression machine. */
export type M8Expr =
  /** Somme des comptes (ou des sommes, `useSum`) des faits datés (`on` : `at`, `until` ou une dimension date) dans l'intervalle. */
  | {
      op: 'sum';
      fact: string | string[];
      where?: M8Where;
      on?: string;
      useSum?: boolean;
    }
  /** Ouverts à la fin de l'intervalle : `at` ≤ fin et (`until` nul ou > fin). */
  | { op: 'open_at_end'; fact: string | string[]; where?: M8Where }
  /** Médiane ou maximum d'une mesure (dimension numérique) pondérée par le compte. */
  | {
      op: 'median' | 'max';
      fact: string | string[];
      measure: string;
      where?: M8Where;
      on?: string;
      /** Diviseur appliqué à la mesure (ex. 24 : heures → jours). */
      divideBy?: number;
    }
  /** Rapport de deux expressions (× `scale`) ; `null` si le dénominateur est nul. */
  | { op: 'ratio'; num: M8Expr; den: M8Expr; scale?: number }
  /** Ventilation par les valeurs d'une dimension (une série par valeur). */
  | { op: 'breakdown'; by: string; expr: M8Expr; keys?: string[] }
  /** Plusieurs séries nommées. */
  | { op: 'multi'; parts: { key: string; expr: M8Expr }[] }
  /** État à la fin de l'intervalle, d'après la dernière lecture d'agrégats (indicateurs « à date »). */
  | {
      op: 'latest';
      fact: string;
      where?: M8Where;
      /** `count` (défaut), `sum`, ou mesure numérique (`median`/`max` d'une dimension). */
      value?: 'count' | 'sum' | { median: string } | { max: string };
    }
  /** Rapport repris tel quel d'une lecture (`numerator`/`denominator` fournis par le module source). */
  | { op: 'latest_ratio_by'; fact: string; by: string; num: string; den: string }
  /** Exécutions réalisées / attendues de la veille (fréquence par stratégie) et écart maximal. */
  | { op: 'runs_vs_expected'; fact: string; where?: M8Where }
  /** Taux pour 1 000 patients-années (jeu d'exposition validé couvrant l'intervalle). */
  | { op: 'exposure_rate'; cases: M8Expr; exposure: string; scale: number }
  /** Valeur non disponible (aucune source) : toujours `null`, avec le motif. */
  | { op: 'unavailable'; reasonKey: string };

const conditionSchema: z.ZodType<M8Condition> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.object({ in: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])) }).strict(),
  z.object({ ne: z.union([z.string(), z.number(), z.boolean(), z.null()]) }).strict(),
  z.object({ nonEmpty: z.literal(true) }).strict(),
  z.object({ notNull: z.literal(true) }).strict(),
]);
const whereSchema = z.record(z.string(), conditionSchema);
const factRef = z.union([z.string(), z.array(z.string()).min(1)]);

function statSchema<O extends 'median' | 'max'>(op: O) {
  return z
    .object({
      op: z.literal(op),
      fact: factRef,
      measure: z.string(),
      where: whereSchema.optional(),
      on: z.string().optional(),
      divideBy: z.number().positive().optional(),
    })
    .strict();
}

/** Schéma d'une {@link M8Expr} (récursif). */
export const m8ExprSchema: z.ZodType<M8Expr> = z.lazy(() =>
  z.discriminatedUnion('op', [
    z
      .object({
        op: z.literal('sum'),
        fact: factRef,
        where: whereSchema.optional(),
        on: z.string().optional(),
        useSum: z.boolean().optional(),
      })
      .strict(),
    z
      .object({ op: z.literal('open_at_end'), fact: factRef, where: whereSchema.optional() })
      .strict(),
    statSchema('median'),
    statSchema('max'),
    z
      .object({
        op: z.literal('ratio'),
        num: m8ExprSchema,
        den: m8ExprSchema,
        scale: z.number().positive().optional(),
      })
      .strict(),
    z
      .object({
        op: z.literal('breakdown'),
        by: z.string(),
        expr: m8ExprSchema,
        keys: z.array(z.string()).optional(),
      })
      .strict(),
    z
      .object({
        op: z.literal('multi'),
        parts: z.array(z.object({ key: z.string(), expr: m8ExprSchema }).strict()).min(1),
      })
      .strict(),
    z
      .object({
        op: z.literal('latest'),
        fact: z.string(),
        where: whereSchema.optional(),
        value: z
          .union([
            z.enum(['count', 'sum']),
            z.object({ median: z.string() }).strict(),
            z.object({ max: z.string() }).strict(),
          ])
          .optional(),
      })
      .strict(),
    z
      .object({
        op: z.literal('latest_ratio_by'),
        fact: z.string(),
        by: z.string(),
        num: z.string(),
        den: z.string(),
      })
      .strict(),
    z
      .object({
        op: z.literal('runs_vs_expected'),
        fact: z.string(),
        where: whereSchema.optional(),
      })
      .strict(),
    z
      .object({
        op: z.literal('exposure_rate'),
        cases: m8ExprSchema,
        exposure: z.string(),
        scale: z.number().positive(),
      })
      .strict(),
    z.object({ op: z.literal('unavailable'), reasonKey: z.string() }).strict(),
  ]),
) as z.ZodType<M8Expr>;

/** Types de faits cités par une expression (récursif). */
export function factKindsOf(expr: M8Expr): string[] {
  const out = new Set<string>();
  const visit = (e: M8Expr) => {
    switch (e.op) {
      case 'sum':
      case 'open_at_end':
      case 'median':
      case 'max':
        (Array.isArray(e.fact) ? e.fact : [e.fact]).forEach((f) => out.add(f));
        break;
      case 'latest':
      case 'latest_ratio_by':
      case 'runs_vs_expected':
        out.add(e.fact);
        break;
      case 'ratio':
        visit(e.num);
        visit(e.den);
        break;
      case 'breakdown':
        visit(e.expr);
        break;
      case 'multi':
        e.parts.forEach((p) => visit(p.expr));
        break;
      case 'exposure_rate':
        visit(e.cases);
        out.add(e.exposure);
        break;
      case 'unavailable':
        break;
    }
  };
  visit(expr);
  return [...out].sort();
}
