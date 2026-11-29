/**
 * Dépôt de M7 : un accès générique par table (`m7_*`), en mémoire (tests, banc d'essai) ou en
 * PostgreSQL (`PrismaM7Store`). Les lignes ont la forme des modèles Prisma (`camelCase`,
 * `Date`). Aucune suppression : les enregistrements réglementés ne sont jamais effacés.
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext } from '@biovigil/contracts';

/** Tables de M7 (nom du délégué Prisma). */
export const M7_TABLES = [
  'm7SystemInventoryItem',
  'm7RiskAssessment',
  'm7Requirement',
  'm7UserRequirement',
  'm7TestCase',
  'm7TestExecution',
  'm7Release',
  'm7TraceabilitySnapshot',
  'm7ConnectorQualification',
  'm7ChangeRequest',
  'm7PeriodicReview',
  'm7AuditTrailReview',
  'm7AccessReview',
  'm7BackupRestoreTest',
  'm7Deviation',
  'm7Capa',
  'm7Sop',
  'm7TrainingRequirement',
  'm7TrainingAssignment',
  'm7Qualification',
  'm7Supplier',
  'm7Audit',
  'm7AuditFinding',
  'm7InspectionEvent',
  'm7InspectionObservation',
  'm7InspectorRequest',
  'm7InspectorSession',
  'm7ContinuityActivation',
  'm7RetroEntry',
  'm7ContinuityTest',
  'm7PrivacyImpactAssessment',
  'm7CrossBorderTransfer',
  'm7PrivacyIncident',
  'm7PrivacyNotice',
] as const;

/** Nom d'une table de M7. */
export type M7Table = (typeof M7_TABLES)[number];

/** Ligne d'une table (forme du modèle Prisma). */
export type M7Row = Record<string, unknown>;

/** Clé primaire d'une table (`code` pour le registre des REQ, `id` sinon). */
export function primaryKey(table: M7Table): string {
  return table === 'm7Requirement' ? 'code' : 'id';
}

/** Dépôt de M7. */
export interface M7Store {
  insert<T extends M7Row>(tctx: TxRequestContext, table: M7Table, row: T): Promise<T>;
  update<T extends M7Row>(
    tctx: TxRequestContext,
    table: M7Table,
    key: string,
    patch: Partial<T>,
  ): Promise<T>;
  get<T extends M7Row>(table: M7Table, key: string): Promise<T | undefined>;
  /** Lignes dont les champs égalent ceux de `where` (filtre simple). */
  list<T extends M7Row>(table: M7Table, where?: Partial<T>): Promise<T[]>;
}

function matches(row: M7Row, where: M7Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => {
    const r = row[k];
    if (r instanceof Date && v instanceof Date) return r.getTime() === v.getTime();
    return r === v;
  });
}

/** Dépôt en mémoire (restauration des lignes si la transaction est annulée). */
export class InMemoryM7Store implements M7Store {
  private readonly tables = new Map<M7Table, Map<string, M7Row>>();

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  private table(t: M7Table): Map<string, M7Row> {
    let m = this.tables.get(t);
    if (!m) {
      m = new Map();
      this.tables.set(t, m);
    }
    return m;
  }

  private put(tctx: TxRequestContext, t: M7Table, key: string, row: M7Row): void {
    const map = this.table(t);
    const before = map.get(key);
    map.set(key, row);
    this.onRollback?.(tctx.tx, () => {
      if (before === undefined) map.delete(key);
      else map.set(key, before);
    });
  }

  async insert<T extends M7Row>(tctx: TxRequestContext, t: M7Table, row: T): Promise<T> {
    const key = String(row[primaryKey(t)]);
    if (this.table(t).has(key)) throw new Error(`m7 store: clé en double ${t}:${key}`);
    const now = new Date();
    const full = { createdAt: now, updatedAt: now, ...row } as T;
    this.put(tctx, t, key, structuredClone(full));
    return full;
  }

  async update<T extends M7Row>(
    tctx: TxRequestContext,
    t: M7Table,
    key: string,
    patch: Partial<T>,
  ): Promise<T> {
    const cur = this.table(t).get(key);
    if (!cur) throw new Error(`m7 store: ligne absente ${t}:${key}`);
    const next = { ...cur, ...patch, updatedAt: new Date() } as unknown as T;
    this.put(tctx, t, key, structuredClone(next));
    return next;
  }

  async get<T extends M7Row>(t: M7Table, key: string): Promise<T | undefined> {
    const row = this.table(t).get(key);
    return row ? (structuredClone(row) as T) : undefined;
  }

  async list<T extends M7Row>(t: M7Table, where?: Partial<T>): Promise<T[]> {
    return [...this.table(t).values()]
      .filter((r) => matches(r, where as M7Row | undefined))
      .map((r) => structuredClone(r) as T);
  }
}
