/**
 * Dépôt de M8 : lecture des faits (projections et lectures d'agrégats) et persistance des
 * définitions, instantanés, rapports mensuels et exports. Interface + implémentation en mémoire
 * (tests) ; l'implémentation PostgreSQL est dans `prisma-store.ts`. M8 n'écrit jamais dans la
 * base d'un autre module.
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import type {
  M8Audience,
  M8DefinitionStatus,
  M8ExecReportStatus,
  M8ExportFormat,
  M8Fact,
  M8SnapshotKind,
  M8SnapshotStatus,
} from '@biovigil/contracts/m8';

/** Version de définition d'indicateur (texte et empreinte ; l'expression vient du catalogue). */
export interface DefinitionRow {
  id: string;
  code: string;
  version: number;
  status: M8DefinitionStatus;
  hashSha256: string;
  /** Textes de cette version (FR et EN) : titre, formule, exclusions, méthode. */
  texts: {
    title: { fr: string; en: string };
    formula: { fr: string; en: string };
    exclusions: { fr: string; en: string };
    method?: { fr: string; en: string } | undefined;
  };
  documentVersionId?: string | undefined;
  approvedAt?: Date | undefined;
  createdBy: string;
  createdAt: Date;
}

/** Instantané. */
export interface SnapshotRow {
  id: string;
  number: string;
  title: string;
  kind: M8SnapshotKind;
  metrics: string[];
  filters: Record<string, unknown>;
  periodFrom: string;
  periodTo: string;
  compareFrom?: string | undefined;
  compareTo?: string | undefined;
  asOf: Date;
  audience: M8Audience;
  smallCellThreshold: number;
  status: M8SnapshotStatus;
  frozenPayload?: unknown;
  definitionsManifest?: { code: string; version: number; hashSha256: string }[] | undefined;
  hashSha256?: string | undefined;
  documentId?: string | undefined;
  supersededById?: string | undefined;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Rapport mensuel à la direction. */
export interface ExecReportRow {
  id: string;
  periodMonth: string;
  snapshotId: string;
  documentVersionId?: string | undefined;
  status: M8ExecReportStatus;
  deadlineId?: string | undefined;
  distributedAt?: Date | undefined;
  distributionLog: { role: string; at: string }[];
  createdAt: Date;
  updatedAt: Date;
}

/** Export. */
export interface ExportRow {
  id: string;
  snapshotId?: string | undefined;
  query: Record<string, unknown>;
  format: M8ExportFormat;
  audience: M8Audience;
  smallCellApplied: boolean;
  fileObjectId: string;
  fileName: string;
  sha256: string;
  createdBy: string;
  createdAt: Date;
}

/** Dépôt de M8. */
export interface M8Store {
  /** Faits connus à `asOf` : événements, états et lectures d'agrégats (voir `compute`). */
  facts(asOf: Date): Promise<M8Fact[]>;
  definitions: {
    list(): Promise<DefinitionRow[]>;
    get(id: string): Promise<DefinitionRow | undefined>;
    save(tctx: TxRequestContext, row: DefinitionRow): Promise<void>;
  };
  snapshots: {
    list(): Promise<SnapshotRow[]>;
    get(id: string): Promise<SnapshotRow | undefined>;
    save(tctx: TxRequestContext, row: SnapshotRow): Promise<void>;
    /** Numéro suivant `BIO-STAT-AAAA-NNNNNN`. */
    nextNumber(tctx: TxRequestContext, year: number): Promise<string>;
  };
  execReports: {
    list(): Promise<ExecReportRow[]>;
    get(id: string): Promise<ExecReportRow | undefined>;
    save(tctx: TxRequestContext, row: ExecReportRow): Promise<void>;
  };
  exports: {
    get(id: string): Promise<ExportRow | undefined>;
    save(tctx: TxRequestContext, row: ExportRow): Promise<void>;
  };
}

/** Champs d'un instantané figé : immuables (déclencheur `m8_snapshot_guard`). */
export const SNAPSHOT_FROZEN_FIELDS = [
  'number',
  'kind',
  'filters',
  'periodFrom',
  'periodTo',
  'compareFrom',
  'compareTo',
  'asOf',
  'audience',
  'smallCellThreshold',
  'frozenPayload',
  'definitionsManifest',
  'hashSha256',
  'createdBy',
  'metrics',
] as const satisfies readonly (keyof SnapshotRow)[];

/** Dépôt en mémoire (tests) : reproduit les gardes d'immutabilité des déclencheurs SQL. */
export class MemoryM8Store implements M8Store {
  factList: M8Fact[] = [];
  private readonly defs = new Map<string, DefinitionRow>();
  private readonly snaps = new Map<string, SnapshotRow>();
  private readonly reports = new Map<string, ExecReportRow>();
  private readonly exps = new Map<string, ExportRow>();
  private seq = new Map<number, number>();

  async facts(): Promise<M8Fact[]> {
    return [...this.factList];
  }

  definitions = {
    list: async () => [...this.defs.values()],
    get: async (id: string) => this.defs.get(id),
    save: async (_t: TxRequestContext, row: DefinitionRow) => {
      const cur = this.defs.get(row.id);
      if (cur && ['approved', 'retired'].includes(cur.status)) {
        const same =
          JSON.stringify([cur.code, cur.version, cur.hashSha256, cur.texts]) ===
          JSON.stringify([row.code, row.version, row.hashSha256, row.texts]);
        const allowed = cur.status === 'approved' && row.status === 'retired';
        if (!same || (cur.status === 'retired' && row.status !== 'retired')) {
          throw new Error('BIOVIGIL_M8_IMMUTABLE: définition approuvée');
        }
        if (row.status !== cur.status && !allowed) throw new Error('BIOVIGIL_M8_IMMUTABLE');
      }
      if (row.status === 'approved') {
        for (const d of this.defs.values()) {
          if (d.code === row.code && d.id !== row.id && d.status === 'approved') {
            throw new Error('m8_metric_definition_one_approved');
          }
        }
      }
      this.defs.set(row.id, { ...row });
    },
  };

  snapshots = {
    list: async () => [...this.snaps.values()],
    get: async (id: string) => this.snaps.get(id),
    save: async (_t: TxRequestContext, row: SnapshotRow) => {
      const cur = this.snaps.get(row.id);
      if (cur && cur.status !== 'draft') {
        for (const f of SNAPSHOT_FROZEN_FIELDS) {
          if (JSON.stringify(cur[f]) !== JSON.stringify(row[f])) {
            throw new Error(`BIOVIGIL_M8_IMMUTABLE: instantané ${cur.number} figé (${f})`);
          }
        }
      }
      this.snaps.set(row.id, { ...row });
    },
    nextNumber: async (_t: TxRequestContext, year: number) => {
      const n = (this.seq.get(year) ?? 0) + 1;
      this.seq.set(year, n);
      return `BIO-STAT-${year}-${String(n).padStart(6, '0')}`;
    },
  };

  execReports = {
    list: async () => [...this.reports.values()],
    get: async (id: string) => this.reports.get(id),
    save: async (_t: TxRequestContext, row: ExecReportRow) => {
      const cur = this.reports.get(row.id);
      if (cur && (cur.periodMonth !== row.periodMonth || cur.snapshotId !== row.snapshotId)) {
        throw new Error('BIOVIGIL_M8_IMMUTABLE: rapport mensuel');
      }
      if (row.status !== 'superseded') {
        for (const r of this.reports.values()) {
          if (r.id !== row.id && r.periodMonth === row.periodMonth && r.status !== 'superseded') {
            throw new Error('m8_exec_report_one_active_per_month');
          }
        }
      }
      this.reports.set(row.id, { ...row });
    },
  };

  exports = {
    get: async (id: string) => this.exps.get(id),
    save: async (_t: TxRequestContext, row: ExportRow) => {
      if (this.exps.has(row.id)) throw new Error('BIOVIGIL_APPEND_ONLY: m8_export');
      this.exps.set(row.id, { ...row });
    },
  };
}
