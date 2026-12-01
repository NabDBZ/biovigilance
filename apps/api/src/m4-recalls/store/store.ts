/**
 * Dépôt de M4 (port générique par table) et implémentation en mémoire.
 *
 * Chaque table `m4_*` est désignée par le nom de son délégué Prisma (`m4Complaint`…) ; les
 * lignes reprennent les champs du modèle Prisma (dates en ISO, décimaux en chaîne). Les lectures
 * reçoivent le contexte transactionnel quand elles suivent une écriture de la même transaction.
 * L'implémentation en mémoire restaure les écritures d'une transaction annulée (`onRollback`) ;
 * l'implémentation PostgreSQL est `PrismaM4Store` (`prisma-store.ts`).
 *
 * Aucune suppression : les tables réglementées portent `deletedAt` (suppression logique).
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { m4Fail } from '../common/platform.js';
import type { M4TableName, M4Tables } from './model.js';

/** Filtre d'égalité simple sur les champs d'une ligne. */
export type M4Where<T> = Partial<{ [K in keyof T]: T[K] }>;

/** Port du dépôt de M4. */
export interface M4Store {
  get<K extends M4TableName>(
    table: K,
    id: UUID,
    tctx?: TxRequestContext,
  ): Promise<M4Tables[K] | undefined>;
  find<K extends M4TableName>(
    table: K,
    where?: M4Where<M4Tables[K]>,
    tctx?: TxRequestContext,
  ): Promise<M4Tables[K][]>;
  insert<K extends M4TableName>(tctx: TxRequestContext, table: K, row: M4Tables[K]): Promise<void>;
  update<K extends M4TableName>(tctx: TxRequestContext, table: K, row: M4Tables[K]): Promise<void>;
}

/** Lit une ligne ou lève `M4_NOT_FOUND`. */
export async function mustGet<K extends M4TableName>(
  store: M4Store,
  table: K,
  id: UUID,
  tctx?: TxRequestContext,
): Promise<M4Tables[K]> {
  const row = await store.get(table, id, tctx);
  if (!row) m4Fail('M4_NOT_FOUND', { table, id });
  return row;
}

const clone = <T>(v: T): T => structuredClone(v);

/** Dépôt en mémoire (tests, banc d'essai). */
export class InMemoryM4Store implements M4Store {
  private readonly tables = new Map<string, Map<string, Record<string, unknown>>>();

  constructor(private readonly onRollback?: (tx: TxClient, fn: () => void) => void) {}

  private table(name: string): Map<string, Record<string, unknown>> {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  async get<K extends M4TableName>(table: K, id: UUID): Promise<M4Tables[K] | undefined> {
    const row = this.table(table).get(id);
    return row ? (clone(row) as unknown as M4Tables[K]) : undefined;
  }

  async find<K extends M4TableName>(
    table: K,
    where: M4Where<M4Tables[K]> = {},
  ): Promise<M4Tables[K][]> {
    const entries = Object.entries(where).filter(([, v]) => v !== undefined);
    return [...this.table(table).values()]
      .filter((row) => entries.every(([k, v]) => row[k] === v))
      .map((row) => clone(row) as unknown as M4Tables[K]);
  }

  async insert<K extends M4TableName>(
    tctx: TxRequestContext,
    table: K,
    row: M4Tables[K],
  ): Promise<void> {
    const t = this.table(table);
    const id = (row as { id: string }).id;
    if (t.has(id)) throw new Error(`clé primaire en double : ${table} ${id}`);
    t.set(id, clone(row) as unknown as Record<string, unknown>);
    this.onRollback?.(tctx.tx, () => t.delete(id));
  }

  async update<K extends M4TableName>(
    tctx: TxRequestContext,
    table: K,
    row: M4Tables[K],
  ): Promise<void> {
    const t = this.table(table);
    const id = (row as { id: string }).id;
    const before = t.get(id);
    if (!before) m4Fail('M4_NOT_FOUND', { table, id });
    t.set(id, clone(row) as unknown as Record<string, unknown>);
    this.onRollback?.(tctx.tx, () => t.set(id, before));
  }
}
