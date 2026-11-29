/**
 * Dépôt de M5 : une table par modèle de `packages/db/schema/m5.prisma`. Les types
 * d'enregistrement sont dérivés des modèles Prisma générés ({@link Row} : `Decimal` → `number`).
 * Deux implémentations : en mémoire ({@link createMemoryM5Store}) et PostgreSQL
 * ({@link createPrismaM5Store}).
 *
 * @packageDocumentation
 */
import type { TxClient } from '@biovigil/contracts';
import type * as P from '@prisma/client';
import { MemoryTable, PrismaTable, type M5Table, type PrismaDelegate } from './table.js';

type DecimalLike = { toFixed(n?: number): string; toNumber(): number };
/** Enregistrement d'un modèle Prisma, `Decimal` converti en `number`. */
export type Row<T> = {
  [K in keyof T]: T[K] extends DecimalLike
    ? number
    : T[K] extends DecimalLike | null
      ? number | null
      : T[K];
};

export type AuthorizationDetailRow = Row<P.M5AuthorizationDetail>;
export type AuthorizationPresentationRow = Row<P.M5AuthorizationPresentation>;
export type ClockEventRow = Row<P.M5ClockEvent>;
export type ServiceStandardRow = Row<P.M5ServiceStandard>;
export type FeeScheduleRow = Row<P.M5FeeSchedule>;
export type BenchmarkRow = Row<P.M5Benchmark>;
export type BaselineRow = Row<P.M5Baseline>;
export type MilestoneRow = Row<P.M5Milestone>;
export type MilestoneDependencyRow = Row<P.M5MilestoneDependency>;
export type MilestoneSnapshotRow = Row<P.M5MilestoneSnapshot>;
export type RecurringObligationRow = Row<P.M5RecurringObligation>;
export type LicensorDealRow = Row<P.M5LicensorDeal>;
export type DealContactRow = Row<P.M5DealContact>;
export type DiligenceItemRow = Row<P.M5DiligenceItem>;
export type SourceRow = Row<P.M5Source>;
export type IngestionRunRow = Row<P.M5IngestionRun>;
export type ExternalDrugProductRow = Row<P.M5ExternalDrugProduct>;
export type ExternalChangeRow = Row<P.M5ExternalChange>;
export type NocRecordRow = Row<P.M5NocRecord>;
export type GenericUnderReviewRow = Row<P.M5GenericUnderReview>;
export type ShortageReportRow = Row<P.M5ShortageReport>;
export type RecallRow = Row<P.M5Recall>;
export type PatentListingRow = Row<P.M5PatentListing>;
export type DataProtectionEntryRow = Row<P.M5DataProtectionEntry>;
export type WatchlistEntryRow = Row<P.M5WatchlistEntry>;
export type AlertRow = Row<P.M5Alert>;
export type RegulatoryItemRow = Row<P.M5RegulatoryItem>;
export type RegulatoryItemTaskRow = Row<P.M5RegulatoryItemTask>;
export type ReferenceFactRow = Row<P.M5ReferenceFact>;
export type AuthorityQuestionRow = Row<P.M5AuthorityQuestion>;
export type SearchRecordDetailRow = Row<P.M5SearchRecordDetail>;
export type SearchResultItemRow = Row<P.M5SearchResultItem>;
export type LegacyImportRow = Row<P.M5LegacyImport>;
export type NpvRunRow = Row<P.M5NpvRun>;
export type KpiSnapshotRow = Row<P.M5KpiSnapshot>;
export type MonthlyReportRow = Row<P.M5MonthlyReport>;

interface TableDef<T> {
  /** Délégué Prisma (`m5Xxx`). */
  delegate: string;
  key: (row: T) => string;
  /** Clause unique Prisma à partir de la clé (défaut : `{ id }`). */
  where?: (key: string) => Record<string, unknown>;
}

const byId = <T extends { id: string }>(delegate: string): TableDef<T> => ({
  delegate,
  key: (r) => r.id,
});

const DEFS = {
  authorizations: byId<AuthorizationDetailRow>('m5AuthorizationDetail'),
  authorizationPresentations: {
    delegate: 'm5AuthorizationPresentation',
    key: (r: AuthorizationPresentationRow) =>
      `${r.authorizationDetailId}|${r.productPresentationId}`,
    where: (k: string) => {
      const [authorizationDetailId, productPresentationId] = k.split('|');
      return {
        authorizationDetailId_productPresentationId: {
          authorizationDetailId,
          productPresentationId,
        },
      };
    },
  } as TableDef<AuthorizationPresentationRow>,
  clockEvents: byId<ClockEventRow>('m5ClockEvent'),
  serviceStandards: byId<ServiceStandardRow>('m5ServiceStandard'),
  feeSchedules: byId<FeeScheduleRow>('m5FeeSchedule'),
  benchmarks: byId<BenchmarkRow>('m5Benchmark'),
  baselines: byId<BaselineRow>('m5Baseline'),
  milestones: byId<MilestoneRow>('m5Milestone'),
  milestoneDependencies: {
    delegate: 'm5MilestoneDependency',
    key: (r: MilestoneDependencyRow) => `${r.milestoneId}|${r.dependsOnId}`,
    where: (k: string) => {
      const [milestoneId, dependsOnId] = k.split('|');
      return { milestoneId_dependsOnId: { milestoneId, dependsOnId } };
    },
  } as TableDef<MilestoneDependencyRow>,
  milestoneSnapshots: byId<MilestoneSnapshotRow>('m5MilestoneSnapshot'),
  recurringObligations: byId<RecurringObligationRow>('m5RecurringObligation'),
  deals: byId<LicensorDealRow>('m5LicensorDeal'),
  dealContacts: byId<DealContactRow>('m5DealContact'),
  diligenceItems: byId<DiligenceItemRow>('m5DiligenceItem'),
  sources: byId<SourceRow>('m5Source'),
  ingestionRuns: byId<IngestionRunRow>('m5IngestionRun'),
  externalProducts: {
    delegate: 'm5ExternalDrugProduct',
    key: (r: ExternalDrugProductRow) => String(r.drugCode),
    where: (k: string) => ({ drugCode: Number(k) }),
  } as TableDef<ExternalDrugProductRow>,
  externalChanges: byId<ExternalChangeRow>('m5ExternalChange'),
  nocRecords: {
    delegate: 'm5NocRecord',
    key: (r: NocRecordRow) => String(r.nocNumber),
    where: (k: string) => ({ nocNumber: Number(k) }),
  } as TableDef<NocRecordRow>,
  genericsUnderReview: byId<GenericUnderReviewRow>('m5GenericUnderReview'),
  shortages: {
    delegate: 'm5ShortageReport',
    key: (r: ShortageReportRow) => r.reportId,
    where: (k: string) => ({ reportId: k }),
  } as TableDef<ShortageReportRow>,
  recalls: {
    delegate: 'm5Recall',
    key: (r: RecallRow) => r.nid,
    where: (k: string) => ({ nid: k }),
  } as TableDef<RecallRow>,
  patents: byId<PatentListingRow>('m5PatentListing'),
  dataProtection: byId<DataProtectionEntryRow>('m5DataProtectionEntry'),
  watchlist: byId<WatchlistEntryRow>('m5WatchlistEntry'),
  alerts: byId<AlertRow>('m5Alert'),
  regulatoryItems: byId<RegulatoryItemRow>('m5RegulatoryItem'),
  regulatoryItemTasks: {
    delegate: 'm5RegulatoryItemTask',
    key: (r: RegulatoryItemTaskRow) => `${r.regulatoryItemId}|${r.taskId}`,
    where: (k: string) => {
      const [regulatoryItemId, taskId] = k.split('|');
      return { regulatoryItemId_taskId: { regulatoryItemId, taskId } };
    },
  } as TableDef<RegulatoryItemTaskRow>,
  referenceFacts: byId<ReferenceFactRow>('m5ReferenceFact'),
  authorityQuestions: byId<AuthorityQuestionRow>('m5AuthorityQuestion'),
  searchDetails: byId<SearchRecordDetailRow>('m5SearchRecordDetail'),
  searchItems: byId<SearchResultItemRow>('m5SearchResultItem'),
  legacyImports: byId<LegacyImportRow>('m5LegacyImport'),
  npvRuns: byId<NpvRunRow>('m5NpvRun'),
  kpiSnapshots: byId<KpiSnapshotRow>('m5KpiSnapshot'),
  monthlyReports: byId<MonthlyReportRow>('m5MonthlyReport'),
};

type Defs = typeof DEFS;
type RowOf<D> = D extends TableDef<infer T> ? T : never;

/** Dépôt de M5 : une table par modèle. */
export type M5Store = { [K in keyof Defs]: M5Table<RowOf<Defs[K]>> };

/** Dépôt en mémoire (annulation sur le crochet de transaction). */
export function createMemoryM5Store(onRollback?: (tx: TxClient, fn: () => void) => void): M5Store {
  const out: Record<string, unknown> = {};
  for (const [name, def] of Object.entries(DEFS)) {
    out[name] = new MemoryTable((def as TableDef<unknown>).key, onRollback);
  }
  return out as M5Store;
}

/** Dépôt PostgreSQL (client Prisma racine ; écritures par `ctx.tx`). */
export function createPrismaM5Store(prisma: unknown): M5Store {
  const out: Record<string, unknown> = {};
  for (const [name, d] of Object.entries(DEFS)) {
    const def = d as TableDef<unknown>;
    const where = def.where ?? ((k: string) => ({ id: k }));
    out[name] = new PrismaTable(
      (db) => (db as Record<string, PrismaDelegate>)[def.delegate] as PrismaDelegate,
      prisma,
      where,
      (row) => where(def.key(row)),
    );
  }
  return out as M5Store;
}
