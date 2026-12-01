/**
 * Dépôt PostgreSQL de M8 (`m8_*`). Les écritures passent par le client transactionnel du
 * contexte (`tctx.tx`) ; les déclencheurs SQL font respecter l'immutabilité (définition
 * approuvée, instantané gelé, rapport, exports). Lecture seule des faits.
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import type { M8Fact } from '@biovigil/contracts/m8';
import type { Prisma, PrismaClient } from '@prisma/client';
import { dayOfInstant } from '../metrics/intervals.js';
import { PrismaProjectionStore } from '../projections/prisma-store.js';
import { stateFacts } from '../projections/projector.js';
import type { DefinitionRow, ExecReportRow, ExportRow, M8Store, SnapshotRow } from './store.js';

type Db = PrismaClient | Prisma.TransactionClient;
const tx = (t: TxRequestContext): Db => t.tx as unknown as Db;
const day = (d: Date) => d.toISOString().slice(0, 10);
const asDay = (v: string) => new Date(`${v}T00:00:00Z`);
const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Dépôt PostgreSQL. */
export class PrismaM8Store implements M8Store {
  constructor(private readonly db: PrismaClient) {}

  async facts(asOf: Date): Promise<M8Fact[]> {
    const asOfDay = dayOfInstant(asOf.toISOString());
    const proj = new PrismaProjectionStore(this.db);
    const ev = await proj.listFacts();
    const out: M8Fact[] = ev
      .filter((f) => f.day <= asOfDay)
      .map((f) => ({ kind: f.factKind, at: f.day, dims: f.dims, count: f.count }));
    out.push(
      ...stateFacts((await proj.listStates()).filter((s) => dayOfInstant(s.openedAt) <= asOfDay)),
    );

    // Lectures d'agrégats : dernière lecture de chaque mois et dernière lecture à `asOf`.
    const pairs = await this.db.m8FactDaily.findMany({
      where: { pullId: { not: null }, pulledDay: { lte: asDay(asOfDay) } },
      distinct: ['factKind', 'pulledDay'],
      select: { factKind: true, pulledDay: true },
    });
    const keep = new Map<string, Set<string>>();
    const byKind = new Map<string, string[]>();
    for (const p of pairs) {
      if (!p.pulledDay) continue;
      byKind.set(p.factKind, [...(byKind.get(p.factKind) ?? []), day(p.pulledDay)]);
    }
    for (const [kind, days] of byKind) {
      const sorted = [...days].sort();
      const lastOfMonth = new Map<string, string>();
      for (const d of sorted) lastOfMonth.set(d.slice(0, 7), d);
      const chosen = new Set([...lastOfMonth.values(), sorted[sorted.length - 1] ?? '']);
      for (const d of chosen) {
        if (!d) continue;
        keep.set(d, new Set([...(keep.get(d) ?? []), kind]));
      }
    }
    for (const [d, kinds] of keep) {
      const rows = await this.db.m8FactDaily.findMany({
        where: { pullId: { not: null }, pulledDay: asDay(d), factKind: { in: [...kinds] } },
        orderBy: [{ factKind: 'asc' }, { id: 'asc' }],
      });
      for (const r of rows) {
        out.push({
          kind: r.factKind,
          at: day(r.day),
          ...(r.untilDay ? { until: day(r.untilDay) } : {}),
          dims: r.dimensionKey as M8Fact['dims'],
          count: Number(r.valueNum),
          ...(r.valueDen !== null ? { sum: Number(r.valueDen) } : {}),
          pulledDay: d,
        });
      }
    }
    return out;
  }

  definitions = {
    list: async (): Promise<DefinitionRow[]> =>
      (
        await this.db.m8MetricDefinition.findMany({
          orderBy: [{ code: 'asc' }, { version: 'asc' }],
        })
      ).map(defRow),
    get: async (id: string) => {
      const r = await this.db.m8MetricDefinition.findUnique({ where: { id } });
      return r ? defRow(r) : undefined;
    },
    save: async (t: TxRequestContext, row: DefinitionRow) => {
      const data = {
        code: row.code,
        version: row.version,
        titleKey: row.code,
        descriptionFr: row.texts.title.fr,
        descriptionEn: row.texts.title.en,
        formula: json({ texts: row.texts }),
        sourceKind: 'aggregate_api',
        sourceRef: [] as string[],
        periodKind: 'month',
        exclusions: json(row.texts.exclusions),
        unit: 'count',
        dimensions: [] as string[],
        ownerRole: 'qa',
        status: row.status,
        documentVersionId: row.documentVersionId ?? null,
        hashSha256: row.hashSha256,
        approvedAt: row.approvedAt ?? null,
      };
      await tx(t).m8MetricDefinition.upsert({
        where: { id: row.id },
        create: { id: row.id, ...data },
        update: data,
      });
    },
  };

  snapshots = {
    list: async (): Promise<SnapshotRow[]> =>
      (await this.db.m8Snapshot.findMany({ orderBy: { createdAt: 'desc' } })).map(snapRow),
    get: async (id: string) => {
      const r = await this.db.m8Snapshot.findUnique({ where: { id } });
      return r ? snapRow(r) : undefined;
    },
    save: async (t: TxRequestContext, row: SnapshotRow) => {
      const data = {
        number: row.number,
        title: row.title,
        kind: row.kind,
        filters: json({ filters: row.filters, metrics: row.metrics }),
        periodFrom: asDay(row.periodFrom),
        periodTo: asDay(row.periodTo),
        compareFrom: row.compareFrom ? asDay(row.compareFrom) : null,
        compareTo: row.compareTo ? asDay(row.compareTo) : null,
        asOf: row.asOf,
        audience: row.audience,
        smallCellThreshold: row.smallCellThreshold,
        status: row.status,
        frozenPayload: row.frozenPayload === undefined ? undefined : json(row.frozenPayload),
        definitionsManifest: row.definitionsManifest ? json(row.definitionsManifest) : undefined,
        hashSha256: row.hashSha256 ?? null,
        documentId: row.documentId ?? null,
        createdBy: row.createdBy,
        supersededById: row.supersededById ?? null,
      };
      await tx(t).m8Snapshot.upsert({
        where: { id: row.id },
        create: { id: row.id, ...data },
        update: data,
      });
    },
    nextNumber: async (t: TxRequestContext, year: number) => {
      const rows = await tx(t).$queryRaw<{ n: bigint }[]>`
        SELECT count(*)::bigint AS n FROM m8_snapshot WHERE number LIKE ${`BIO-STAT-${year}-%`}`;
      const n = Number(rows[0]?.n ?? 0) + 1;
      return `BIO-STAT-${year}-${String(n).padStart(6, '0')}`;
    },
  };

  execReports = {
    list: async (): Promise<ExecReportRow[]> =>
      (await this.db.m8ExecReport.findMany({ orderBy: { periodMonth: 'desc' } })).map(reportRow),
    get: async (id: string) => {
      const r = await this.db.m8ExecReport.findUnique({ where: { id } });
      return r ? reportRow(r) : undefined;
    },
    save: async (t: TxRequestContext, row: ExecReportRow) => {
      const data = {
        periodMonth: row.periodMonth,
        snapshotId: row.snapshotId,
        documentVersionId: row.documentVersionId ?? null,
        status: row.status,
        deadlineId: row.deadlineId ?? null,
        distributedAt: row.distributedAt ?? null,
        distributionLog: json(row.distributionLog),
      };
      await tx(t).m8ExecReport.upsert({
        where: { id: row.id },
        create: { id: row.id, ...data },
        update: data,
      });
    },
  };

  exports = {
    get: async (id: string): Promise<ExportRow | undefined> => {
      const r = await this.db.m8Export.findUnique({ where: { id } });
      if (!r) return undefined;
      const q = r.query as { fileName?: string };
      return {
        id: r.id,
        snapshotId: r.snapshotId ?? undefined,
        query: r.query as Record<string, unknown>,
        format: r.format as ExportRow['format'],
        audience: r.audience as ExportRow['audience'],
        smallCellApplied: r.smallCellApplied,
        fileObjectId: r.fileObjectId,
        fileName: q.fileName ?? `m8-export-${r.id}`,
        sha256: r.sha256,
        createdBy: r.createdBy,
        createdAt: r.createdAt,
      };
    },
    save: async (t: TxRequestContext, row: ExportRow) => {
      await tx(t).m8Export.create({
        data: {
          id: row.id,
          snapshotId: row.snapshotId ?? null,
          query: json({ ...row.query, fileName: row.fileName }),
          format: row.format,
          audience: row.audience,
          smallCellApplied: row.smallCellApplied,
          fileObjectId: row.fileObjectId,
          sha256: row.sha256,
          createdBy: row.createdBy,
        },
      });
    },
  };
}

type DefRecord = Awaited<ReturnType<PrismaClient['m8MetricDefinition']['findFirstOrThrow']>>;
function defRow(r: DefRecord): DefinitionRow {
  const texts = (r.formula as { texts: DefinitionRow['texts'] }).texts;
  return {
    id: r.id,
    code: r.code,
    version: r.version,
    status: r.status as DefinitionRow['status'],
    hashSha256: r.hashSha256,
    texts,
    documentVersionId: r.documentVersionId ?? undefined,
    approvedAt: r.approvedAt ?? undefined,
    createdBy: '',
    createdAt: r.createdAt,
  };
}

type SnapRecord = Awaited<ReturnType<PrismaClient['m8Snapshot']['findFirstOrThrow']>>;
function snapRow(r: SnapRecord): SnapshotRow {
  const f = r.filters as { filters: Record<string, unknown>; metrics: string[] };
  return {
    id: r.id,
    number: r.number,
    title: r.title,
    kind: r.kind as SnapshotRow['kind'],
    metrics: f.metrics,
    filters: f.filters,
    periodFrom: day(r.periodFrom),
    periodTo: day(r.periodTo),
    compareFrom: r.compareFrom ? day(r.compareFrom) : undefined,
    compareTo: r.compareTo ? day(r.compareTo) : undefined,
    asOf: r.asOf,
    audience: r.audience as SnapshotRow['audience'],
    smallCellThreshold: r.smallCellThreshold,
    status: r.status as SnapshotRow['status'],
    frozenPayload: r.frozenPayload ?? undefined,
    definitionsManifest: (r.definitionsManifest ?? undefined) as SnapshotRow['definitionsManifest'],
    hashSha256: r.hashSha256 ?? undefined,
    documentId: r.documentId ?? undefined,
    supersededById: r.supersededById ?? undefined,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

type ReportRecord = Awaited<ReturnType<PrismaClient['m8ExecReport']['findFirstOrThrow']>>;
function reportRow(r: ReportRecord): ExecReportRow {
  return {
    id: r.id,
    periodMonth: r.periodMonth,
    snapshotId: r.snapshotId,
    documentVersionId: r.documentVersionId ?? undefined,
    status: r.status as ExecReportRow['status'],
    deadlineId: r.deadlineId ?? undefined,
    distributedAt: r.distributedAt ?? undefined,
    distributionLog: r.distributionLog as ExecReportRow['distributionLog'],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}
