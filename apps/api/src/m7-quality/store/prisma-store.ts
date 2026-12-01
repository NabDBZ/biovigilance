/**
 * Dépôt PostgreSQL de M7 : délégués Prisma des tables `m7_*` (client de la transaction en
 * écriture, client principal en lecture). Les contrôles d'intégrité (CHECK, déclencheurs
 * d'ajout seulement et d'interdiction de suppression) sont en base (migrations M7-01 à M7-03).
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { primaryKey, type M7Row, type M7Store, type M7Table } from './store.js';

interface Delegate {
  create(args: { data: M7Row }): Promise<M7Row>;
  update(args: { where: M7Row; data: M7Row }): Promise<M7Row>;
  findUnique(args: { where: M7Row }): Promise<M7Row | null>;
  findMany(args: { where?: M7Row }): Promise<M7Row[]>;
}

/** Dépôt PostgreSQL de M7. */
export class PrismaM7Store implements M7Store {
  constructor(private readonly db: PrismaClient) {}

  private delegate(client: unknown, table: M7Table): Delegate {
    return (client as Record<M7Table, Delegate>)[table];
  }

  private tx(tctx: TxRequestContext): unknown {
    return (tctx.tx as unknown) ?? this.db;
  }

  async insert<T extends M7Row>(tctx: TxRequestContext, table: M7Table, row: T): Promise<T> {
    return (await this.delegate(this.tx(tctx), table).create({ data: row })) as T;
  }

  async update<T extends M7Row>(
    tctx: TxRequestContext,
    table: M7Table,
    key: string,
    patch: Partial<T>,
  ): Promise<T> {
    const pk = primaryKey(table);
    const data = Object.fromEntries(
      Object.entries(patch).filter(([k]) => k !== pk && k !== 'createdAt' && k !== 'updatedAt'),
    );
    return (await this.delegate(this.tx(tctx), table).update({
      where: { [primaryKey(table)]: key },
      data,
    })) as T;
  }

  async get<T extends M7Row>(table: M7Table, key: string): Promise<T | undefined> {
    const row = await this.delegate(this.db, table).findUnique({
      where: { [primaryKey(table)]: key },
    });
    return (row ?? undefined) as T | undefined;
  }

  async list<T extends M7Row>(table: M7Table, where?: Partial<T>): Promise<T[]> {
    return (await this.delegate(this.db, table).findMany(
      where ? { where: where as M7Row } : {},
    )) as T[];
  }
}
