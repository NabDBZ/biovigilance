/**
 * Dépôt PostgreSQL de M4 (tables `m4_*`). Générique : la conversion des champs (horodatage ISO ↔
 * `Date`, date locale `@db.Date` ↔ `Date` à minuit UTC, décimal ↔ chaîne) est déduite du modèle
 * Prisma (DMMF). Les écritures passent par la transaction `ctx.tx` (client Prisma transactionnel) ;
 * les contraintes et déclencheurs des migrations M4 (immuabilité, contrôles) s'appliquent.
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { M4TableName, M4Tables } from './model.js';
import type { M4Store, M4Where } from './store.js';

type Kind = 'instant' | 'day' | 'decimal';
type Delegate = {
  findUnique(args: unknown): Promise<Record<string, unknown> | null>;
  findMany(args: unknown): Promise<Record<string, unknown>[]>;
  create(args: unknown): Promise<unknown>;
  update(args: unknown): Promise<unknown>;
};

/** Champs à convertir par modèle Prisma (délégué → champ → nature). */
function conversions(): Map<string, Map<string, Kind>> {
  const out = new Map<string, Map<string, Kind>>();
  for (const model of Prisma.dmmf.datamodel.models) {
    if (!model.name.startsWith('M4')) continue;
    const fields = new Map<string, Kind>();
    for (const f of model.fields) {
      if (f.kind !== 'scalar') continue;
      if (f.type === 'DateTime') {
        const native = (f as { nativeType?: readonly unknown[] | null }).nativeType;
        fields.set(f.name, native?.[0] === 'Date' ? 'day' : 'instant');
      } else if (f.type === 'Decimal') fields.set(f.name, 'decimal');
    }
    out.set(model.name.charAt(0).toLowerCase() + model.name.slice(1), fields);
  }
  return out;
}

function toDb(value: unknown, kind: Kind | undefined): unknown {
  if (value === null || value === undefined || !kind) return value;
  if (Array.isArray(value)) return value.map((v) => toDb(v, kind));
  if (kind === 'instant') return new Date(value as string);
  if (kind === 'day') return new Date(`${(value as string).slice(0, 10)}T00:00:00Z`);
  return new Prisma.Decimal(value as string);
}

function fromDb(value: unknown, kind: Kind | undefined): unknown {
  if (value === null || value === undefined || !kind) return value;
  if (kind === 'instant') return (value as Date).toISOString();
  if (kind === 'day') return (value as Date).toISOString().slice(0, 10);
  return (value as Prisma.Decimal).toString();
}

/** Dépôt PostgreSQL générique de M4. */
export class PrismaM4Store implements M4Store {
  private readonly kinds = conversions();

  constructor(private readonly db: PrismaClient) {}

  private delegate(table: string, tctx?: TxRequestContext): Delegate {
    const client = (tctx?.tx as unknown as Record<string, Delegate> | undefined) ?? undefined;
    return (client?.[table] ?? (this.db as unknown as Record<string, Delegate>)[table]) as Delegate;
  }

  private encode(table: string, row: Record<string, unknown>): Record<string, unknown> {
    const k = this.kinds.get(table);
    const out: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(row)) {
      if (value === undefined) continue;
      out[field] = toDb(value, k?.get(field));
    }
    return out;
  }

  private decode<T>(table: string, row: Record<string, unknown>): T {
    const k = this.kinds.get(table);
    const out: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(row)) out[field] = fromDb(value, k?.get(field));
    return out as T;
  }

  async get<K extends M4TableName>(
    table: K,
    id: UUID,
    tctx?: TxRequestContext,
  ): Promise<M4Tables[K] | undefined> {
    const row = await this.delegate(table, tctx).findUnique({ where: { id } });
    return row ? this.decode<M4Tables[K]>(table, row) : undefined;
  }

  async find<K extends M4TableName>(
    table: K,
    where: M4Where<M4Tables[K]> = {},
    tctx?: TxRequestContext,
  ): Promise<M4Tables[K][]> {
    const rows = await this.delegate(table, tctx).findMany({
      where: this.encode(table, where as Record<string, unknown>),
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => this.decode<M4Tables[K]>(table, r));
  }

  async insert<K extends M4TableName>(
    tctx: TxRequestContext,
    table: K,
    row: M4Tables[K],
  ): Promise<void> {
    await this.delegate(table, tctx).create({
      data: this.encode(table, row as unknown as Record<string, unknown>),
    });
  }

  async update<K extends M4TableName>(
    tctx: TxRequestContext,
    table: K,
    row: M4Tables[K],
  ): Promise<void> {
    const { id, ...data } = row as unknown as Record<string, unknown>;
    await this.delegate(table, tctx).update({ where: { id }, data: this.encode(table, data) });
  }
}
