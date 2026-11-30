/**
 * Énumérations de M8, statistiques et tableaux de bord consolidés (`M8_statistiques.md` §3, §5).
 *
 * @packageDocumentation
 */
import { z } from 'zod';

/** États d'un instantané (`m8_snapshot.status`, §3). */
export const M8_SNAPSHOT_STATUSES = [
  'draft',
  'frozen',
  'in_review',
  'signed',
  'distributed',
  'superseded',
] as const;
/** État d'un instantané. */
export type M8SnapshotStatus = (typeof M8_SNAPSHOT_STATUSES)[number];
/** Schéma d'un {@link M8SnapshotStatus}. */
export const m8SnapshotStatusSchema = z.enum(M8_SNAPSHOT_STATUSES);

/** Nature d'un instantané (§5). */
export const M8_SNAPSHOT_KINDS = ['committee', 'exec_monthly', 'adhoc'] as const;
/** Nature d'un instantané. */
export type M8SnapshotKind = (typeof M8_SNAPSHOT_KINDS)[number];
/** Schéma d'un {@link M8SnapshotKind}. */
export const m8SnapshotKindSchema = z.enum(M8_SNAPSHOT_KINDS);

/** Audience d'un export ou d'un instantané (petits nombres, REQ-M8-002). */
export const M8_AUDIENCES = ['internal', 'external'] as const;
/** Audience. */
export type M8Audience = (typeof M8_AUDIENCES)[number];
/** Schéma d'une {@link M8Audience}. */
export const m8AudienceSchema = z.enum(M8_AUDIENCES);

/** Formats d'export (§10). */
export const M8_EXPORT_FORMATS = ['csv', 'xlsx', 'pdfa'] as const;
/** Format d'export. */
export type M8ExportFormat = (typeof M8_EXPORT_FORMATS)[number];
/** Schéma d'un {@link M8ExportFormat}. */
export const m8ExportFormatSchema = z.enum(M8_EXPORT_FORMATS);

/** États d'une définition d'indicateur (§3). */
export const M8_DEFINITION_STATUSES = ['draft', 'in_review', 'approved', 'retired'] as const;
/** État d'une définition. */
export type M8DefinitionStatus = (typeof M8_DEFINITION_STATUSES)[number];
/** Schéma d'un {@link M8DefinitionStatus}. */
export const m8DefinitionStatusSchema = z.enum(M8_DEFINITION_STATUSES);

/** Origine des faits d'un indicateur (§5). */
export const M8_SOURCE_KINDS = ['event_projection', 'aggregate_api'] as const;
/** Origine des faits. */
export type M8SourceKind = (typeof M8_SOURCE_KINDS)[number];
/** Schéma d'un {@link M8SourceKind}. */
export const m8SourceKindSchema = z.enum(M8_SOURCE_KINDS);

/** Période d'un indicateur (§9) : `at_date` = état à la fin de chaque intervalle. */
export const M8_PERIOD_KINDS = ['month', 'quarter', 'year', 'at_date', 'version'] as const;
/** Période d'un indicateur. */
export type M8PeriodKind = (typeof M8_PERIOD_KINDS)[number];
/** Schéma d'un {@link M8PeriodKind}. */
export const m8PeriodKindSchema = z.enum(M8_PERIOD_KINDS);

/** Granularité des séries (§7 ; `month` par défaut). */
export const M8_GRANULARITIES = ['week', 'month', 'quarter', 'year'] as const;
/** Granularité. */
export type M8Granularity = (typeof M8_GRANULARITIES)[number];
/** Schéma d'une {@link M8Granularity}. */
export const m8GranularitySchema = z.enum(M8_GRANULARITIES);

/** Unités d'un indicateur. */
export const M8_UNITS = ['count', 'ratio', 'rate_per_1000', 'days', 'hours', 'cad'] as const;
/** Unité d'un indicateur. */
export type M8Unit = (typeof M8_UNITS)[number];
/** Schéma d'une {@link M8Unit}. */
export const m8UnitSchema = z.enum(M8_UNITS);

/** Tableaux de bord (§9). */
export const M8_DASHBOARDS = ['products', 'protocols', 'compliance'] as const;
/** Tableau de bord. */
export type M8Dashboard = (typeof M8_DASHBOARDS)[number];
/** Schéma d'un {@link M8Dashboard}. */
export const m8DashboardSchema = z.enum(M8_DASHBOARDS);

/** Types d'entités suivies par les projections (`m8_entity_state.entity_kind`, §5). */
export const M8_ENTITY_KINDS = [
  'signal',
  'recall',
  'shortage',
  'rsd_incident',
  'complaint',
  'authorization',
  'capa',
  'deviation',
  'training_assignment',
  'validation_protocol',
  'literature_strategy',
  'rmp_commitment',
  'submission',
  'deadline',
] as const;
/** Type d'entité suivie. */
export type M8EntityKind = (typeof M8_ENTITY_KINDS)[number];
/** Schéma d'un {@link M8EntityKind}. */
export const m8EntityKindSchema = z.enum(M8_ENTITY_KINDS);

/** États d'un rapport mensuel à la direction (§3). */
export const M8_EXEC_REPORT_STATUSES = [
  'draft',
  'in_review',
  'signed',
  'distributed',
  'superseded',
] as const;
/** État d'un rapport mensuel. */
export type M8ExecReportStatus = (typeof M8_EXEC_REPORT_STATUSES)[number];
/** Schéma d'un {@link M8ExecReportStatus}. */
export const m8ExecReportStatusSchema = z.enum(M8_EXEC_REPORT_STATUSES);

/** Significations admises sur le rapport mensuel (§10 : `authored`, `reviewed`, `approved`). */
export const M8_EXEC_REPORT_MEANINGS = ['authored', 'reviewed', 'approved'] as const;
/** Signification d'une signature du rapport mensuel. */
export type M8ExecReportMeaning = (typeof M8_EXEC_REPORT_MEANINGS)[number];
/** Schéma d'une {@link M8ExecReportMeaning}. */
export const m8ExecReportMeaningSchema = z.enum(M8_EXEC_REPORT_MEANINGS);

/** État d'une lecture d'agrégats (`m8_aggregate_pull.status`). */
export const M8_PULL_STATUSES = ['succeeded', 'failed', 'not_served'] as const;
/** État d'une lecture d'agrégats. */
export type M8PullStatus = (typeof M8_PULL_STATUSES)[number];
/** Schéma d'un {@link M8PullStatus}. */
export const m8PullStatusSchema = z.enum(M8_PULL_STATUSES);
