/**
 * Dépôt PostgreSQL de M2 (tables `m2_*`, migration `m2_01_init`). Conversion générique pilotée
 * par le DMMF de Prisma : `DateTime @db.Date` ↔ `AAAA-MM-JJ`, autres `DateTime` ↔ ISO UTC,
 * `Decimal` ↔ chaîne. Les écritures passent par la transaction `ctx.tx` ; les contraintes de la
 * base (chevauchement de périodes, unicité, ajout seulement) sont traduites en erreurs M2.
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import { Prisma, type PrismaClient } from '@prisma/client';
import { fail } from '../common/platform.js';
import { M2_KINDS, type M2Kind, type M2Rec } from './model.js';
import type { M2Store, M2Where } from './store.js';

type Tx = Prisma.TransactionClient;

interface FieldMeta {
  name: string;
  kind: 'date' | 'instant' | 'decimal' | 'json' | 'other';
}

const META = new Map<string, FieldMeta[]>();

function fieldsOf(model: string): FieldMeta[] {
  let m = META.get(model);
  if (m) return m;
  const def = Prisma.dmmf.datamodel.models.find((x) => x.name === model);
  if (!def) throw new Error(`modèle Prisma inconnu : ${model}`);
  m = def.fields
    .filter((f) => f.kind !== 'object')
    .map((f) => {
      const native = (f as { nativeType?: [string, string[]] | null }).nativeType?.[0];
      const kind: FieldMeta['kind'] =
        f.type === 'DateTime'
          ? native === 'Date'
            ? 'date'
            : 'instant'
          : f.type === 'Decimal'
            ? 'decimal'
            : f.type === 'Json'
              ? 'json'
              : 'other';
      return { name: f.name, kind };
    });
  META.set(model, m);
  return m;
}

function fromDb(model: string, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fieldsOf(model)) {
    const v = row[f.name];
    if (v === null || v === undefined) out[f.name] = null;
    else if (f.kind === 'date') out[f.name] = (v as Date).toISOString().slice(0, 10);
    else if (f.kind === 'instant') out[f.name] = (v as Date).toISOString();
    else if (f.kind === 'decimal') out[f.name] = (v as Prisma.Decimal).toString();
    else out[f.name] = v;
  }
  return out;
}

function toDb(model: string, rec: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fieldsOf(model)) {
    if (!(f.name in rec)) continue;
    const v = rec[f.name];
    if (v === undefined) continue;
    if (v === null) out[f.name] = f.kind === 'json' ? Prisma.DbNull : null;
    else if (f.kind === 'date') out[f.name] = new Date(`${v as string}T00:00:00.000Z`);
    else if (f.kind === 'instant') out[f.name] = new Date(v as string);
    else if (f.kind === 'decimal') out[f.name] = new Prisma.Decimal(v as string);
    else out[f.name] = v;
  }
  return out;
}

type Op = (args: unknown) => Promise<unknown>;
interface Delegate {
  findUnique: Op;
  findMany: Op;
  create: Op;
  update: Op;
}

/** Délégué Prisma d'une nature (`m2PeriodicReport`, …). */
function delegate(db: Tx | PrismaClient, kind: M2Kind): Delegate {
  const model = M2_KINDS[kind].model;
  const name = model.charAt(0).toLowerCase() + model.slice(1);
  return (db as unknown as Record<string, Delegate>)[name] as Delegate;
}

function translate(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes('M2_PERIOD_OVERLAP')) fail('CONFLICT', 'period_overlap');
  if (msg.includes('BIOVIGIL_APPEND_ONLY')) fail('INVALID_STATE', 'append_only');
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    fail('CONFLICT', 'duplicate', { target: String(e.meta?.['target'] ?? '') });
  }
  throw e;
}

/** Dépôt PostgreSQL de M2. */
export class PrismaM2Store implements M2Store {
  constructor(private readonly db: PrismaClient) {}

  private tx(tctx: TxRequestContext): Tx {
    return tctx.tx as unknown as Tx;
  }

  async get<K extends M2Kind>(kind: K, id: string): Promise<M2Rec<K> | undefined> {
    const row = (await delegate(this.db, kind).findUnique({ where: { id } })) as Record<
      string,
      unknown
    > | null;
    return row ? (fromDb(M2_KINDS[kind].model, row) as M2Rec<K>) : undefined;
  }

  async find<K extends M2Kind>(
    kind: K,
    where: M2Where<K> = {},
    opts: { includeDeleted?: boolean } = {},
  ): Promise<M2Rec<K>[]> {
    const model = M2_KINDS[kind].model;
    const w = toDb(model, where as Record<string, unknown>);
    const hasDeleted = fieldsOf(model).some((f) => f.name === 'deletedAt');
    if (hasDeleted && !opts.includeDeleted && !('deletedAt' in w)) w['deletedAt'] = null;
    const rows = (await delegate(this.db, kind).findMany({
      where: w,
      orderBy: { id: 'asc' },
    })) as Record<string, unknown>[];
    return rows.map((r) => fromDb(model, r) as M2Rec<K>);
  }

  async insert<K extends M2Kind>(
    tctx: TxRequestContext,
    kind: K,
    rec: M2Rec<K>,
  ): Promise<M2Rec<K>> {
    const model = M2_KINDS[kind].model;
    try {
      const row = (await delegate(this.tx(tctx), kind).create({
        data: toDb(model, rec as Record<string, unknown>),
      })) as Record<string, unknown>;
      return fromDb(model, row) as M2Rec<K>;
    } catch (e) {
      return translate(e);
    }
  }

  async update<K extends M2Kind>(
    tctx: TxRequestContext,
    kind: K,
    rec: M2Rec<K>,
  ): Promise<M2Rec<K>> {
    const model = M2_KINDS[kind].model;
    const { id, ...data } = toDb(model, rec as Record<string, unknown>);
    try {
      const row = (await delegate(this.tx(tctx), kind).update({
        where: { id },
        data,
      })) as Record<string, unknown>;
      return fromDb(model, row) as M2Rec<K>;
    } catch (e) {
      return translate(e);
    }
  }

  async nextNumber(tctx: TxRequestContext, prefix: string, year: number): Promise<string> {
    const rows = await this.tx(tctx).$queryRaw<{ n: string }[]>`
      SELECT biovigil_number(${prefix}, ${year}::integer, 4) AS n`;
    const n = rows[0]?.n;
    if (!n) throw new Error('biovigil_number sans résultat');
    return n;
  }
}
