/**
 * DTO de l'API de M8 (`/api/v1/m8/...`, `M8_statistiques.md` §7). **Aucune PII** : identifiants,
 * codes, dates, nombres et libellés de définitions seulement.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoDateSchema, isoInstantSchema, sha256HexSchema, uuidSchema } from '../common.js';
import { roleCodeSchema } from '../authz.js';
import { esignProofSchema, signatureChallengeSchema } from '../esign.js';
import {
  m8AudienceSchema,
  m8DashboardSchema,
  m8DefinitionStatusSchema,
  m8ExecReportMeaningSchema,
  m8ExecReportStatusSchema,
  m8ExportFormatSchema,
  m8GranularitySchema,
  m8PeriodKindSchema,
  m8SnapshotKindSchema,
  m8SnapshotStatusSchema,
  m8SourceKindSchema,
  m8UnitSchema,
} from './enums.js';

const bilingual = z.object({ fr: z.string(), en: z.string() }).strict();
const kpiCode = z.string().regex(/^KPI-M8-\d{3}$/);
/** Mois `YYYY-MM`. */
export const periodMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** Filtres communs (§7), sans contrôles croisés (chaîne de requête OpenAPI). */
export const m8FiltersBaseSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    compareFrom: isoDateSchema.optional(),
    compareTo: isoDateSchema.optional(),
    productId: uuidSchema.optional(),
    presentationId: uuidSchema.optional(),
    substanceId: uuidSchema.optional(),
    rsdSchedule: z.string().max(20).optional(),
    partnerId: uuidSchema.optional(),
    protocolKind: z.string().max(40).optional(),
    protocolRef: z.string().max(80).optional(),
    ruleCode: z
      .string()
      .regex(/^(CORE|M[1-8])_[A-Z0-9_]+$/)
      .optional(),
    granularity: m8GranularitySchema.default('month'),
    asOf: isoInstantSchema.optional(),
  })
  .strict();

/** Filtres communs (§7). */
export const m8FiltersSchema = m8FiltersBaseSchema
  .refine((f) => f.from <= f.to, { message: 'from ≤ to', path: ['to'] })
  .refine((f) => (f.compareFrom === undefined) === (f.compareTo === undefined), {
    message: 'compareFrom et compareTo vont ensemble',
    path: ['compareTo'],
  });
/** Filtres. */
export type M8Filters = z.infer<typeof m8FiltersSchema>;

/** Point d'une série (valeur `null` = non disponible). */
export const m8PointSchema = z
  .object({
    bucket: z.string(),
    from: isoDateSchema,
    to: isoDateSchema,
    value: z.number().nullable(),
    numerator: z.number().optional(),
    denominator: z.number().optional(),
    /** Cellule masquée (petits nombres) : `value` est alors `null` et `display` vaut « < N ». */
    suppressed: z.boolean(),
    display: z.string().optional(),
  })
  .strict();
/** Point. */
export type M8Point = z.infer<typeof m8PointSchema>;

/** Série nommée. */
export const m8SeriesSchema = z
  .object({ key: z.string(), points: z.array(m8PointSchema) })
  .strict();
/** Série. */
export type M8Series = z.infer<typeof m8SeriesSchema>;

/** Vue d'une définition d'indicateur (`GET /metrics`). */
export const m8MetricDefinitionViewSchema = z
  .object({
    id: uuidSchema.optional(),
    code: kpiCode,
    version: z.number().int().positive(),
    status: m8DefinitionStatusSchema,
    title: bilingual,
    formula: bilingual,
    source: bilingual,
    sourceKind: m8SourceKindSchema,
    sourceRefs: z.array(z.string()),
    periodKind: m8PeriodKindSchema,
    exclusions: bilingual,
    unit: m8UnitSchema,
    dimensions: z.array(z.string()),
    ownerRole: roleCodeSchema,
    dashboard: m8DashboardSchema,
    section: z.string(),
    method: bilingual.optional(),
    hashSha256: sha256HexSchema,
    fixtureRef: z.string(),
    expected: z.record(z.string(), z.array(z.number().nullable())),
    approvedAt: isoInstantSchema.optional(),
    hasDrilldown: z.boolean(),
  })
  .strict();
/** Vue d'une définition. */
export type M8MetricDefinitionView = z.infer<typeof m8MetricDefinitionViewSchema>;

/** Réponse de `GET /metrics`. */
export const m8MetricListSchema = z
  .object({ items: z.array(m8MetricDefinitionViewSchema) })
  .strict();

/** Réponse de `GET /metrics/:code/series`. */
export const m8MetricSeriesSchema = z
  .object({
    definition: z
      .object({
        code: kpiCode,
        version: z.number().int().positive(),
        status: m8DefinitionStatusSchema,
        hashSha256: sha256HexSchema,
        unit: m8UnitSchema,
      })
      .strict(),
    series: z.array(m8SeriesSchema),
    comparison: z.array(m8SeriesSchema).optional(),
    suppressed: z.array(z.boolean()),
    asOf: isoInstantSchema,
    ignoredFilters: z.array(z.string()),
    smallCell: z.object({ threshold: z.number().int().positive(), applied: z.boolean() }).strict(),
  })
  .strict();
/** Série d'un indicateur. */
export type M8MetricSeries = z.infer<typeof m8MetricSeriesSchema>;

/** Section d'un tableau de bord. */
export const m8DashboardSectionSchema = z
  .object({
    section: z.string(),
    metrics: z.array(m8MetricSeriesSchema),
    /** Section sans source (ex. études post-commercialisation, QO-M8-02). */
    unavailableReasonKey: z.string().optional(),
  })
  .strict();

/** Réponse de `GET /dashboards/{products,protocols,compliance}`. */
export const m8DashboardViewSchema = z
  .object({
    dashboard: m8DashboardSchema,
    asOf: isoInstantSchema,
    sections: z.array(m8DashboardSectionSchema),
    /** Renvois sans duplication (ex. rapport mensuel des homologations de M5, QO-M8-03). */
    references: z.array(
      z.object({ module: z.string(), href: z.string(), labelKey: z.string() }).strict(),
    ),
  })
  .strict();
/** Tableau de bord. */
export type M8DashboardView = z.infer<typeof m8DashboardViewSchema>;

/** Chaîne de requête de `GET /drilldown/:code` : filtres + série et intervalle cliqués. */
export const m8DrilldownQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    seriesKey: z.string().max(120).optional(),
    presentationId: uuidSchema.optional(),
    substanceId: uuidSchema.optional(),
    ruleCode: z.string().max(80).optional(),
  })
  .strict();

/** Réponse du passage au détail : un lien seulement (jamais de données de détail). */
export const m8DrilldownSchema = z
  .object({ module: z.string(), href: z.string().regex(/^\/[A-Za-z0-9/_\-?=&.:%]*$/) })
  .strict();

/** Requête d'export (§10). */
export const m8ExportRequestSchema = z
  .object({
    metrics: z.array(kpiCode).min(1).max(60),
    filters: m8FiltersSchema,
    format: m8ExportFormatSchema,
    audience: m8AudienceSchema,
    locale: z.enum(['fr', 'en']).default('fr'),
  })
  .strict();
/** Requête d'export. */
export type M8ExportRequest = z.infer<typeof m8ExportRequestSchema>;

/** Résultat d'un export. */
export const m8ExportResultSchema = z
  .object({
    exportId: uuidSchema,
    fileUrl: z.string(),
    fileName: z.string(),
    sha256: sha256HexSchema,
    smallCellApplied: z.boolean(),
    format: m8ExportFormatSchema,
  })
  .strict();

/** Création d'un instantané. */
export const m8SnapshotCreateSchema = z
  .object({
    title: z.string().min(1).max(200),
    kind: m8SnapshotKindSchema,
    metrics: z.array(kpiCode).min(1).max(60),
    filters: m8FiltersSchema,
    audience: m8AudienceSchema,
  })
  .strict();
/** Création d'un instantané. */
export type M8SnapshotCreate = z.infer<typeof m8SnapshotCreateSchema>;

/** Vue d'un instantané. */
export const m8SnapshotViewSchema = z
  .object({
    id: uuidSchema,
    number: z.string(),
    title: z.string(),
    kind: m8SnapshotKindSchema,
    audience: m8AudienceSchema,
    status: m8SnapshotStatusSchema,
    periodFrom: isoDateSchema,
    periodTo: isoDateSchema,
    compareFrom: isoDateSchema.optional(),
    compareTo: isoDateSchema.optional(),
    asOf: isoInstantSchema,
    smallCellThreshold: z.number().int(),
    metrics: z.array(z.string()),
    hashSha256: sha256HexSchema.optional(),
    signatureId: uuidSchema.optional(),
    supersededById: uuidSchema.optional(),
    createdBy: uuidSchema,
    createdAt: isoInstantSchema,
    /** Valeurs figées (présentes à partir de `frozen`). */
    payload: z.array(m8MetricSeriesSchema).optional(),
    definitionsManifest: z
      .array(z.object({ code: z.string(), version: z.number(), hashSha256: z.string() }).strict())
      .optional(),
  })
  .strict();
/** Vue d'un instantané. */
export type M8SnapshotView = z.infer<typeof m8SnapshotViewSchema>;

/** Liste des instantanés. */
export const m8SnapshotListSchema = z.object({ items: z.array(m8SnapshotViewSchema) }).strict();

/** Signature (`EsignProof`). */
export const m8SignSchema = z.object({ esign: esignProofSchema }).strict();
/** Renvoi en brouillon (motif obligatoire). */
export const m8ReasonSchema = z.object({ reason: z.string().min(3).max(2000) }).strict();
/** Défi de signature. */
export const m8ChallengeSchema = signatureChallengeSchema;

/** Vue d'un rapport mensuel. */
export const m8ExecReportViewSchema = z
  .object({
    id: uuidSchema,
    periodMonth: periodMonthSchema,
    status: m8ExecReportStatusSchema,
    snapshotId: uuidSchema,
    snapshotNumber: z.string(),
    deadlineId: uuidSchema.optional(),
    signatures: z.array(
      z
        .object({
          meaning: m8ExecReportMeaningSchema,
          signatureId: uuidSchema,
          signedAt: isoInstantSchema,
        })
        .strict(),
    ),
    distributedAt: isoInstantSchema.optional(),
    distributionLog: z.array(z.object({ role: z.string(), at: isoInstantSchema }).strict()),
    /** Renvoi au rapport mensuel des homologations de M5 (QO-M8-03 : deux rapports). */
    m5ReportRef: z.string().optional(),
  })
  .strict();
/** Vue d'un rapport mensuel. */
export type M8ExecReportView = z.infer<typeof m8ExecReportViewSchema>;

/** Liste des rapports mensuels. */
export const m8ExecReportListSchema = z.object({ items: z.array(m8ExecReportViewSchema) }).strict();

/** Paramètre de mois. */
export const m8MonthParamsSchema = z.object({ month: periodMonthSchema }).strict();
/** Paramètre d'identifiant. */
export const m8IdParamsSchema = z.object({ id: uuidSchema }).strict();
/** Paramètre de code d'indicateur. */
export const m8CodeParamsSchema = z.object({ code: kpiCode }).strict();

/** Signature d'un rapport mensuel. */
export const m8ExecReportSignSchema = z
  .object({ meaning: m8ExecReportMeaningSchema, esign: esignProofSchema })
  .strict();
/** Demande de défi d'un rapport mensuel. */
export const m8ExecReportChallengeRequestSchema = z
  .object({ meaning: m8ExecReportMeaningSchema })
  .strict();

/** Rédaction d'une nouvelle version de définition (texte seulement ; l'expression reste celle du catalogue validé). */
export const m8DefinitionDraftSchema = z
  .object({
    code: kpiCode,
    title: bilingual,
    formula: bilingual,
    exclusions: bilingual,
    method: bilingual.optional(),
  })
  .strict();

/** Commande du travailleur (rapport du mois précédent, lecture des agrégats). */
export const m8JobSchema = z
  .object({
    kind: z.enum(['generate_exec_report']),
    periodMonth: periodMonthSchema,
    asOf: isoInstantSchema,
  })
  .strict();
