/**
 * Exécution d'une fonction dans une transaction de base de données. Si le contexte porte déjà
 * une transaction (`ctx.tx`), la fonction s'y joint : l'audit et l'écriture métier restent
 * atomiques (`CLAUDE.md` §2).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxClient, TxRequestContext } from '@biovigil/contracts';
import { isSqlClient, type SqlClient } from './sql.js';

/** Exécuteur de transactions. */
export interface TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
}

/** Client capable d'ouvrir une transaction interactive (client Prisma). */
export interface TransactionalClient extends SqlClient {
  $transaction<T>(
    fn: (tx: SqlClient) => Promise<T>,
    options?: { maxWait?: number; timeout?: number; isolationLevel?: string },
  ): Promise<T>;
}

/** Exécuteur fondé sur `$transaction` d'un client Prisma. */
export function prismaTransactionRunner(
  client: TransactionalClient,
  options: { maxWait?: number; timeout?: number } = {},
): TransactionRunner {
  return {
    run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T> {
      if (isSqlClient(ctx.tx)) return fn(ctx as TxRequestContext);
      return client.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }), options);
    },
  };
}
