/**
 * Exécuteur de transactions Prisma de M2 : ouvre `ctx.tx` (client transactionnel) pour le dépôt,
 * l'audit et l'outbox, qui écrivent dans la même transaction.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxClient, TxRequestContext } from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import type { M2TransactionRunner } from './platform.js';

/** Transactions Prisma ; une transaction déjà ouverte (`ctx.tx`) est réutilisée. */
export class PrismaM2Transactions implements M2TransactionRunner {
  constructor(
    private readonly db: PrismaClient,
    private readonly opts: { timeoutMs?: number } = {},
  ) {}

  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T> {
    if (ctx.tx) return fn(ctx as TxRequestContext);
    return this.db.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }), {
      timeout: this.opts.timeoutMs ?? 30_000,
    });
  }
}
