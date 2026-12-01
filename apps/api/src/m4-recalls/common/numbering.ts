/**
 * Numérotation lisible de M4 par la fonction SQL `biovigil_number(prefix, year, width)` de M0
 * (compteur transactionnel par préfixe et année HE). Préfixes de 2 à 10 lettres : la spec
 * écrit `BIO-RSD-INC-…`, `BIO-RSD-RM-…` ; le socle n'admet pas de tiret dans le préfixe, d'où
 * `BIO-RSDINC-…` (écart consigné au CHANGELOG).
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import { m4Fail } from './platform.js';

/** Préfixes de M4 et largeur du compteur (M4 §5). */
export const M4_NUMBER_PREFIXES = {
  PQ: 6, // plainte : BIO-PQ-2027-000001
  ERS: 4, // évaluation des risques : BIO-ERS-2027-0001
  RAP: 4, // rappel : BIO-RAP-2027-0001
  PEN: 4, // pénurie
  CES: 4, // cessation
  RSDINC: 4, // incident RSD
  DES: 4, // destruction
  RET: 6, // retour
  CMD: 6, // commande écrite
} as const;

/** Préfixe de numérotation de M4. */
export type M4NumberPrefix = keyof typeof M4_NUMBER_PREFIXES;

/** Attribution transactionnelle d'un numéro lisible. */
export interface M4NumberAllocator {
  next(tctx: TxRequestContext, prefix: M4NumberPrefix, year: number): Promise<string>;
}

/** Client SQL minimal (adaptateur Prisma `$queryRawUnsafe` en production). */
export interface M4SqlQueryable {
  query<R>(sql: string, params: unknown[]): Promise<{ rows: R[] }>;
}

/** Attribution par `biovigil_number()` de M0 (PostgreSQL). */
export class SqlM4NumberAllocator implements M4NumberAllocator {
  constructor(private readonly sql: (tctx: TxRequestContext) => M4SqlQueryable) {}

  async next(tctx: TxRequestContext, prefix: M4NumberPrefix, year: number): Promise<string> {
    const { rows } = await this.sql(tctx).query<{ n: string }>(
      // Prisma transmet les entiers en `bigint` : année et largeur typées pour la fonction SQL.
      'SELECT biovigil_number($1, $2::integer, $3::integer) AS n',
      [prefix, year, M4_NUMBER_PREFIXES[prefix]],
    );
    const n = rows[0]?.n;
    if (!n) m4Fail('M4_MISSING_FIELD', { field: 'number', prefix });
    return n;
  }
}

/** Attribution en mémoire (mêmes formats). */
export class InMemoryM4NumberAllocator implements M4NumberAllocator {
  private readonly counters = new Map<string, number>();

  constructor(private readonly onRollback?: (tctx: TxRequestContext, fn: () => void) => void) {}

  async next(tctx: TxRequestContext, prefix: M4NumberPrefix, year: number): Promise<string> {
    const key = `${prefix}-${year}`;
    const value = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, value);
    this.onRollback?.(tctx, () => this.counters.set(key, value - 1));
    return `BIO-${prefix}-${year}-${String(value).padStart(M4_NUMBER_PREFIXES[prefix], '0')}`;
  }
}
