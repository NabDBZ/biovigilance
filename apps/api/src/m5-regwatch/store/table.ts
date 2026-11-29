/**
 * Table générique du dépôt de M5 : une interface ({@link M5Table}), une implémentation en mémoire
 * (tests, démonstration ; annulation par le crochet de transaction) et une implémentation
 * PostgreSQL par un délégué Prisma (tables `m5_*`, migration `m5_01_init`).
 *
 * Les enregistrements reprennent les champs scalaires des modèles Prisma (`DateTime` → `Date`,
 * `Decimal` → `number`) ; aucune relation Prisma n'est chargée.
 *
 * @packageDocumentation
 */
import type { TxClient, TxRequestContext } from '@biovigil/contracts';

/** Filtre d'égalité simple (champs scalaires). */
export type Where<T> = { [K in keyof T]?: T[K] };

/** Table du dépôt de M5. */
export interface M5Table<T> {
  get(key: string): Promise<T | undefined>;
  list(where?: Where<T>): Promise<T[]>;
  /** Crée ou remplace (dans la transaction). */
  save(tctx: TxRequestContext, row: T): Promise<T>;
}

/** Copie profonde d'un enregistrement (dates comprises). */
export function clone<T>(row: T): T {
  return structuredClone(row);
}

function matches<T>(row: T, where?: Where<T>): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) continue;
    const cur = (row as Record<string, unknown>)[k];
    if (cur instanceof Date && v instanceof Date) {
      if (cur.getTime() !== v.getTime()) return false;
    } else if (cur !== v) return false;
  }
  return true;
}

/** Table en mémoire ; l'écriture est annulée si la transaction l'est. */
export class MemoryTable<T> implements M5Table<T> {
  private readonly rows = new Map<string, T>();

  constructor(
    private readonly keyOf: (row: T) => string,
    private readonly onRollback?: (tx: TxClient, fn: () => void) => void,
  ) {}

  async get(key: string): Promise<T | undefined> {
    const r = this.rows.get(key);
    return r === undefined ? undefined : clone(r);
  }

  async list(where?: Where<T>): Promise<T[]> {
    return [...this.rows.values()].filter((r) => matches(r, where)).map(clone);
  }

  async save(tctx: TxRequestContext, row: T): Promise<T> {
    const key = this.keyOf(row);
    const prev = this.rows.get(key);
    this.rows.set(key, clone(row));
    this.onRollback?.(tctx.tx, () => {
      if (prev === undefined) this.rows.delete(key);
      else this.rows.set(key, prev);
    });
    return clone(row);
  }

  /** Nombre de lignes (tests). */
  get size(): number {
    return this.rows.size;
  }
}

/** Délégué Prisma minimal (`prisma.m5Xxx`). */
export interface PrismaDelegate {
  findUnique(args: { where: Record<string, unknown> }): Promise<unknown>;
  findMany(args: { where?: Record<string, unknown> }): Promise<unknown[]>;
  upsert(args: {
    where: Record<string, unknown>;
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): Promise<unknown>;
}

/** Convertit les `Decimal` Prisma en nombres. */
function fromDb<T>(row: unknown): T {
  if (row === null || typeof row !== 'object') return row as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (v !== null && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) {
      const ctor = (v as { constructor?: { name?: string } }).constructor?.name;
      out[k] = ctor === 'Decimal' || ctor === 'i' ? Number(String(v)) : v;
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

/** Retire les clés `undefined` (Prisma les refuse dans `create`). */
function toDb(row: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Table PostgreSQL par un délégué Prisma ; les écritures passent par `ctx.tx`. */
export class PrismaTable<T> implements M5Table<T> {
  constructor(
    private readonly delegate: (db: unknown) => PrismaDelegate,
    private readonly root: unknown,
    private readonly whereOf: (key: string) => Record<string, unknown>,
    private readonly whereOfRow: (row: T) => Record<string, unknown>,
  ) {}

  async get(key: string): Promise<T | undefined> {
    const r = await this.delegate(this.root).findUnique({ where: this.whereOf(key) });
    return r ? fromDb<T>(r) : undefined;
  }

  async list(where?: Where<T>): Promise<T[]> {
    const rows = await this.delegate(this.root).findMany(where ? { where: toDb(where) } : {});
    return rows.map((r) => fromDb<T>(r));
  }

  async save(tctx: TxRequestContext, row: T): Promise<T> {
    const data = toDb(row);
    const r = await this.delegate(tctx.tx).upsert({
      where: this.whereOfRow(row),
      create: data,
      update: data,
    });
    return fromDb<T>(r);
  }
}
