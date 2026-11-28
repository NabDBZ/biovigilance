/**
 * DTO de lecture agrégée et de restitution de M1 : API agrégée des cas (DC-M2-03, consommée par
 * M2 et M8), métriques du sommaire annuel, tableau de bord de conformité, exports, indicateurs de
 * configuration (`/api/v1/m1/…`, M1 §7, §9).
 *
 * **L'API agrégée ne contient aucune PII** : identifiants, codes, dates, booléens, comptes
 * (contrôlé par les tests anti-PII de `test/m1`).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import {
  isoDateSchema,
  isoInstantSchema,
  localeSchema,
  pageRequestQuerySchema,
  uuidSchema,
} from '../common.js';
import { countryCodeSchema } from '../referentials.js';
import { configKeySchema } from '../settings.js';
import {
  ageGroupSchema,
  caseStatusSchema,
  expectednessSchema,
  intakeChannelSchema,
  outcomeSchema,
  reportTypeSchema,
  seriousnessCriterionSchema,
  sexSchema,
  sourceNatureSchema,
  specialSituationSchema,
} from './enums.js';
import { m1RuleCodeSchema } from './case.js';
import { ptRefSchema } from './pii.js';

// ───────────────────────────── API agrégée (DC-M2-03) ─────────────────────────────

/**
 * Chaîne de requête de `GET /aggregate/cases` : période de réception et instant de gel `asOf`
 * (reproductible : seules les versions verrouillées à `asOf` sont lues ; même `asOf` = même
 * résultat).
 */
export const aggregateCasesQuerySchema = pageRequestQuerySchema.extend({
  substanceId: uuidSchema.optional(),
  receivedFrom: isoDateSchema,
  receivedTo: isoDateSchema,
  asOf: isoInstantSchema,
});
/** Requête de l'API agrégée. */
export type AggregateCasesQuery = z.infer<typeof aggregateCasesQuerySchema>;

/** Ligne de l'API agrégée : un cas, **sans PII**. */
export const aggregateCaseSchema = z
  .object({
    caseId: uuidSchema,
    /** Version verrouillée retenue à `asOf`. */
    versionNo: z.number().int().positive(),
    receivedAt: isoInstantSchema,
    day0: isoDateSchema,
    country: countryCodeSchema.optional(),
    /** C.1.3 et nature (spontané ou sollicité). */
    sourceType: reportTypeSchema,
    sourceNature: sourceNatureSchema,
    serious: z.boolean(),
    seriousnessCriteria: z.array(seriousnessCriterionSchema),
    expectedness: expectednessSchema,
    outcome: outcomeSchema,
    ageGroup: ageGroupSchema.optional(),
    sex: sexSchema,
    pts: z.array(ptRefSchema),
    specialSituations: z.array(specialSituationSchema),
    suspectPresentationIds: z.array(uuidSchema),
    suspectProductIds: z.array(uuidSchema),
    submittedToHcAt: isoInstantSchema.optional(),
    nullified: z.boolean(),
  })
  .strict();
/** Ligne de l'API agrégée. */
export type AggregateCase = z.infer<typeof aggregateCaseSchema>;

/** Réponse de `GET /aggregate/cases`. */
export const aggregateCasesResponseSchema = z
  .object({
    asOf: isoInstantSchema,
    receivedFrom: isoDateSchema,
    receivedTo: isoDateSchema,
    items: z.array(aggregateCaseSchema),
    nextCursor: z.string().optional(),
    total: z.number().int().nonnegative(),
  })
  .strict();

// ───────────────────────────── Sommaire annuel (aperçu, §9.11) ─────────────────────────────

/** Chaîne de requête de `GET /metrics/annual-summary` (période de 12 mois). */
export const annualSummaryQuerySchema = z.object({
  productId: uuidSchema.optional(),
  from: isoDateSchema,
  to: isoDateSchema,
});

const countBy = <K extends z.ZodTypeAny>(key: K) =>
  z.array(z.object({ key, count: z.number().int().nonnegative() }).strict());

/** Métriques agrégées (comptes, calculés depuis `/aggregate/cases`). */
export const annualSummarySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    asOf: isoInstantSchema,
    total: z.number().int().nonnegative(),
    byProduct: countBy(uuidSchema),
    byPresentation: countBy(uuidSchema),
    bySeriousness: countBy(z.enum(['serious', 'non_serious'])),
    byExpectedness: countBy(expectednessSchema),
    bySource: countBy(reportTypeSchema),
    byCountry: countBy(countryCodeSchema),
    bySoc: countBy(z.number().int()),
    byPt: countBy(z.number().int()),
    bySpecialSituation: countBy(specialSituationSchema),
  })
  .strict();

// ───────────────────────────── Tableau de bord de conformité (§9.10) ─────────────────────────────

/** Dimensions de regroupement du tableau de bord. */
export const COMPLIANCE_GROUP_BY = [
  'month',
  'product',
  'din',
  'source',
  'partner',
  'rule',
] as const;

/** Chaîne de requête de `GET /dashboards/compliance`. */
export const complianceDashboardQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  groupBy: z.enum(COMPLIANCE_GROUP_BY).default('month'),
});

/** Indicateurs de conformité (REQ-M1-035) ; aucune PII. */
export const complianceDashboardSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    groupBy: z.enum(COMPLIANCE_GROUP_BY),
    targetOnTimeRate: z.number().min(0).max(1),
    groups: z.array(
      z
        .object({
          key: z.string().max(100),
          reportable: z.number().int().nonnegative(),
          submittedOnTime: z.number().int().nonnegative(),
          onTimeRate: z.number().min(0).max(1).optional(),
          late: z.number().int().nonnegative(),
          medianDay0ToSubmissionDays: z.number().nonnegative().optional(),
          ackRejectionRate: z.number().min(0).max(1).optional(),
        })
        .strict(),
    ),
    lateCauses: z.array(
      z
        .object({
          cause: z.enum(['partner', 'internal', 'technical', 'ack_rejection']),
          count: z.number().int().nonnegative(),
          lateDays: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    dueSoon: z
      .object({ atJ5: z.number().int().nonnegative(), atJ2: z.number().int().nonnegative() })
      .strict(),
    partnerTimeliness: z.array(
      z
        .object({
          partnerId: uuidSchema,
          exchanges: z.number().int().nonnegative(),
          late: z.number().int().nonnegative(),
        })
        .strict(),
    ),
    openFollowUps: z.number().int().nonnegative(),
    pregnanciesInFollowUp: z.number().int().nonnegative(),
    volumeByChannel: z.array(
      z.object({ channel: intakeChannelSchema, count: z.number().int().nonnegative() }).strict(),
    ),
    controlledSubstanceCases: z.number().int().nonnegative(),
    specialSituations: z.array(
      z
        .object({ situation: specialSituationSchema, count: z.number().int().nonnegative() })
        .strict(),
    ),
    byRule: z.array(
      z.object({ ruleCode: m1RuleCodeSchema, count: z.number().int().nonnegative() }).strict(),
    ),
  })
  .strict();

// ───────────────────────────── Exports ─────────────────────────────

/** Chaîne de requête de `GET /cases/{id}/exports/cioms`. */
export const ciomsExportQuerySchema = z.object({
  lang: localeSchema.default('fr'),
  format: z.enum(['pdfa', 'docx']).default('pdfa'),
});

/** Chaîne de requête de `GET /exports/line-listing` (filtres, aucune PII). */
export const lineListingQuerySchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  productId: uuidSchema.optional(),
  status: caseStatusSchema.optional(),
  serious: z.enum(['true', 'false']).optional(),
  format: z.enum(['csv', 'pdfa']).default('csv'),
  lang: localeSchema.default('fr'),
});

/** Réponse d'un export (fichier rendu par M0 documents, export audité). */
export const exportResultSchema = z
  .object({
    exportId: uuidSchema,
    fileId: uuidSchema,
    format: z.enum(['pdfa', 'docx', 'csv']),
    fileSha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

// ───────────────────────────── Indicateurs de configuration ─────────────────────────────

/** Valeur d'un indicateur de configuration de M1 (lecture ; modification par M0, INT-15). */
export const m1FlagViewSchema = z
  .object({
    key: configKeySchema,
    value: z.union([z.boolean(), z.string().max(100), z.number()]),
    prudentDefault: z.union([z.boolean(), z.string().max(100), z.number()]),
    isDefault: z.boolean(),
    changedAt: isoInstantSchema.optional(),
    changeRequestId: uuidSchema.optional(),
  })
  .strict();

/** Réponse de `GET /config/flags`. */
export const m1FlagsResponseSchema = z.object({ flags: z.array(m1FlagViewSchema) }).strict();
