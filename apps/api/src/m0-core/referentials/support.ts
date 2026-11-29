/**
 * Outils communs des services des référentiels (lot M0-42) : erreurs normalisées, dates locales
 * (colonnes `@db.Date`, jour civil America/Toronto), pagination par décalage, transaction
 * auditée et traduction des erreurs Prisma (unicité, clé étrangère) sans valeur.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  MAX_PAGE_LIMIT,
  type BiovigilErrorCode,
  type EntityRef,
  type JsonValue,
  type PageRequest,
  type RequestContext,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { torontoDateOf } from '@biovigil/deadlines';

/** Client de transaction Prisma. */
export type Tx = Prisma.TransactionClient;

/** Taille de page par défaut des listes. */
export const DEFAULT_PAGE_LIMIT = 50;

/** Lève une erreur normalisée (clé i18n, paramètres sans PII). */
export function fail(
  code: BiovigilErrorCode,
  key: string,
  params?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, key, params);
}

/** Référence d'entité de M0. */
export function m0Ref(type: string, id: string): EntityRef {
  return { module: 'm0', type, id: id as UUID };
}

/** Date `YYYY-MM-DD` d'une colonne `@db.Date` (minuit UTC). */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Date `YYYY-MM-DD` d'une valeur facultative. */
export function optDate(d: Date | null | undefined): string | undefined {
  return d ? isoDate(d) : undefined;
}

/** Valeur de colonne `@db.Date` d'une date `YYYY-MM-DD`. */
export function dbDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** Date civile du jour à l'heure de l'Est. */
export function torontoToday(now: Date): string {
  const d = torontoDateOf(now.getTime());
  return `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

/** Décalage et taille d'une page (curseur = décalage décimal). */
export function pageWindow(page: PageRequest = {}): { skip: number; take: number } {
  const cursor = page.cursor;
  if (cursor !== undefined && !/^\d{1,9}$/.test(cursor)) fail('VALIDATION', 'errors.page.cursor');
  const take = page.limit ?? DEFAULT_PAGE_LIMIT;
  if (!Number.isInteger(take) || take < 1 || take > MAX_PAGE_LIMIT) {
    fail('VALIDATION', 'errors.page.limit');
  }
  return { skip: cursor === undefined ? 0 : Number(cursor), take };
}

/** Curseur suivant d'une page. */
export function nextCursor(skip: number, count: number, total: number): { nextCursor?: string } {
  return skip + count < total ? { nextCursor: String(skip + count) } : {};
}

/**
 * Exécute `fn` dans une transaction (celle de l'appelant si `ctx.tx` est fourni) ; les erreurs
 * d'unicité et de clé étrangère deviennent `CONFLICT` et `VALIDATION` (nom de contrainte
 * seulement, jamais la valeur).
 */
export async function inTransaction<T>(
  db: PrismaClient,
  ctx: RequestContext,
  fn: (tx: Tx, tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  try {
    if (ctx.tx) return await fn(ctx.tx as unknown as Tx, ctx as TxRequestContext);
    return await db.$transaction((tx) => fn(tx, { ...ctx, tx: tx as unknown as TxClient }));
  } catch (error) {
    throw translatePrismaError(error);
  }
}

/** Traduit une erreur connue de Prisma en erreur normalisée (sinon la renvoie telle quelle). */
export function translatePrismaError(error: unknown): unknown {
  const e = error as { code?: unknown; meta?: { target?: unknown; field_name?: unknown } };
  if (error instanceof BiovigilError || typeof e?.code !== 'string') return error;
  if (e.code === 'P2002') {
    const target = Array.isArray(e.meta?.target)
      ? e.meta.target.join(',')
      : String(e.meta?.target ?? '');
    return new BiovigilError('CONFLICT', 'errors.referentials.duplicate', { target });
  }
  if (e.code === 'P2003') {
    return new BiovigilError('VALIDATION', 'errors.referentials.reference_not_found', {
      field: String(e.meta?.field_name ?? ''),
    });
  }
  return error;
}
