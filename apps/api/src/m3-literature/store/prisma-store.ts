/**
 * Dépôt PostgreSQL de M3 (tables `m3_*`, migration `m3_01_init`). Les écritures passent par la
 * transaction `ctx.tx` (client Prisma transactionnel) ; les contraintes (unicités, une stratégie
 * active par substance, aucune suppression) sont garanties par la base et traduites en erreurs
 * typées de M3. Conversion générique des champs : dates civiles (`@db.Date`), instants, décimaux
 * et octets (PII chiffrée), d'après {@link M3_TABLE_DEFS}.
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { Prisma, type PrismaClient } from '@prisma/client';
import { m3Fail } from '../common/platform.js';
import { M3_TABLE_DEFS, type M3Table, type M3Tables } from './model.js';
import type { M3Store, Where } from './store.js';

type Delegate = {
  findUnique(args: unknown): Promise<Record<string, unknown> | null>;
  findMany(args: unknown): Promise<Record<string, unknown>[]>;
  create(args: unknown): Promise<unknown>;
  update(args: unknown): Promise<unknown>;
};

function toDb(table: M3Table, row: Record<string, unknown>): Record<string, unknown> {
  const def = M3_TABLE_DEFS[table];
  const out: Record<string, unknown> = { ...row };
  for (const f of def.dates ?? []) {
    if (typeof out[f] === 'string') out[f] = new Date(`${out[f] as string}T00:00:00Z`);
  }
  for (const f of def.instants ?? []) {
    if (typeof out[f] === 'string') out[f] = new Date(out[f] as string);
  }
  for (const f of def.decimals ?? []) {
    if (typeof out[f] === 'string') out[f] = new Prisma.Decimal(out[f] as string);
  }
  for (const f of def.bytes ?? []) {
    if (typeof out[f] === 'string') out[f] = Buffer.from(out[f] as string, 'base64');
  }
  for (const [k, v] of Object.entries(out)) {
    if (v === null && (k === 'limits' || k === 'criteriaChecklist')) out[k] = Prisma.DbNull;
  }
  return out;
}

function fromDb<K extends M3Table>(table: K, row: Record<string, unknown>): M3Tables[K] {
  const def = M3_TABLE_DEFS[table];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      out[k] = def.dates?.includes(k) ? v.toISOString().slice(0, 10) : v.toISOString();
    } else if (v instanceof Prisma.Decimal) {
      out[k] = v.toFixed(2);
    } else if (v instanceof Uint8Array) {
      out[k] = Buffer.from(v).toString('base64');
    } else out[k] = v;
  }
  return out as unknown as M3Tables[K];
}

function translate(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  const constraint = /m3_[a-z0-9_]+/.exec(msg)?.[0] ?? 'unknown';
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    m3Fail('CONFLICT', 'unique_violation', { constraint });
  }
  if (msg.includes('BIOVIGIL_APPEND_ONLY')) m3Fail('INVALID_STATE', 'append_only', { constraint });
  if (msg.includes('one_active_per_substance')) {
    m3Fail('CONFLICT', 'unique_violation', {
      constraint: 'm3_lit_strategy_one_active_per_substance',
    });
  }
  if (msg.includes('_check')) m3Fail('VALIDATION', 'constraint_violation', { constraint });
  throw e;
}

/** Dépôt PostgreSQL de M3. */
export class PrismaM3Store implements M3Store {
  constructor(private readonly db: PrismaClient) {}

  private delegate(table: M3Table, client?: unknown): Delegate {
    const c = (client ?? this.db) as unknown as Record<string, Delegate>;
    return c[M3_TABLE_DEFS[table].model] as Delegate;
  }

  async get<K extends M3Table>(table: K, id: UUID): Promise<M3Tables[K] | undefined> {
    const r = await this.delegate(table).findUnique({ where: { id } });
    return r ? fromDb(table, r) : undefined;
  }

  async list<K extends M3Table>(table: K, where?: Where<M3Tables[K]>): Promise<M3Tables[K][]> {
    const w = where
      ? toDb(
          table,
          Object.fromEntries(Object.entries(where).filter(([, v]) => v !== undefined)) as Record<
            string,
            unknown
          >,
        )
      : {};
    const rows = await this.delegate(table).findMany({ where: w });
    return rows.map((r) => fromDb(table, r));
  }

  async insert<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]) {
    try {
      await this.delegate(table, tctx.tx).create({
        data: toDb(table, row as unknown as Record<string, unknown>),
      });
    } catch (e) {
      translate(e);
    }
  }

  async update<K extends M3Table>(tctx: TxRequestContext, table: K, row: M3Tables[K]) {
    const { id, ...data } = toDb(table, row as unknown as Record<string, unknown>);
    try {
      await this.delegate(table, tctx.tx).update({ where: { id }, data });
    } catch (e) {
      translate(e);
    }
  }
}
