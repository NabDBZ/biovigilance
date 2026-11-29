/**
 * Numérotation de M1 (lot M1-17) : numéros lisibles `BIO-ICSR-AAAA-NNNNNN` (cas) et
 * `BIO-INT-AAAA-NNNNNN` (intakes) par la fonction SQL `biovigil_number(prefix, year)` de M0
 * (compteur transactionnel par préfixe et année HE : un ROLLBACK rend le numéro, pas de trou), et
 * identifiants E2B dérivés : C.1.1 `CA-BIOMED-AAAANNNNNN` (sans tiret dans le segment entreprise,
 * REQ-M1-037) et C.1.8.1 (repris d'un partenaire, sinon égal à C.1.1).
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import { fail } from '../common/platform.js';

/** Préfixes de numérotation de M1 (`biovigil_number`). */
export type M1NumberPrefix = 'ICSR' | 'INT';

/** Motifs des numéros de M1. */
export const CASE_NUMBER_PATTERN = /^BIO-ICSR-(\d{4})-(\d{6})$/;
export const INTAKE_NUMBER_PATTERN = /^BIO-INT-\d{4}-\d{6}$/;
export const SAFETY_REPORT_ID_PATTERN = /^CA-BIOMED-\d{10}$/;

/** Attribution transactionnelle d'un numéro lisible. */
export interface NumberAllocator {
  next(tctx: TxRequestContext, prefix: M1NumberPrefix, year: number): Promise<string>;
}

/** Client SQL minimal (compatible `pg.Client` ; adaptateur Prisma `$queryRawUnsafe` en production). */
export interface SqlQueryable {
  query<R>(sql: string, params: unknown[]): Promise<{ rows: R[] }>;
}

/** Attribution par `biovigil_number()` de M0 (PostgreSQL). */
export class SqlNumberAllocator implements NumberAllocator {
  /**
   * @param sql fonction qui rend le client SQL de la transaction courante (`ctx.tx`)
   */
  constructor(private readonly sql: (tctx: TxRequestContext) => SqlQueryable) {}

  async next(tctx: TxRequestContext, prefix: M1NumberPrefix, year: number): Promise<string> {
    const { rows } = await this.sql(tctx).query<{ n: string }>(
      'SELECT biovigil_number($1, $2) AS n',
      [prefix, year],
    );
    const n = rows[0]?.n;
    if (!n) fail('INVALID_STATE', 'numbering_failed', { prefix });
    return n;
  }
}

/** Attribution en mémoire (mêmes formats, compteur par préfixe et année). */
export class InMemoryNumberAllocator implements NumberAllocator {
  private readonly counters = new Map<string, number>();

  constructor(private readonly onRollback?: (tctx: TxRequestContext, fn: () => void) => void) {}

  async next(tctx: TxRequestContext, prefix: M1NumberPrefix, year: number): Promise<string> {
    const key = `${prefix}-${year}`;
    const value = (this.counters.get(key) ?? 0) + 1;
    if (value > 999_999) fail('INVALID_STATE', 'numbering_capacity', { prefix, year });
    this.counters.set(key, value);
    this.onRollback?.(tctx, () => this.counters.set(key, value - 1));
    return `BIO-${prefix}-${year}-${String(value).padStart(6, '0')}`;
  }
}

/** C.1.1 dérivé du numéro de cas : `BIO-ICSR-2027-000123` → `CA-BIOMED-2027000123`. */
export function safetyReportIdFor(caseNumber: string): string {
  const m = CASE_NUMBER_PATTERN.exec(caseNumber);
  if (!m) fail('VALIDATION', 'case_number_format');
  return `CA-BIOMED-${m[1]}${m[2]}`;
}

/**
 * C.1.8.1 (identifiant mondial unique) : repris tel quel d'un partenaire ou d'une autorité qui l'a
 * déjà attribué (un retransmetteur ne le modifie jamais, REQ-M1-037), sinon égal à C.1.1.
 */
export function worldwideUidFor(safetyReportId: string, inherited?: string): string {
  const uid = inherited?.trim();
  return uid ? uid : safetyReportId;
}
