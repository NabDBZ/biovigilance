/**
 * Client SQL minimal, compatible structurellement avec un client Prisma et avec un client de
 * transaction Prisma (`$transaction(async (tx) => …)`). Les paquets de plateforme l'utilisent pour
 * rester indépendants du client généré (les requêtes sont paramétrées : `$1`, `$2`, …).
 *
 * @packageDocumentation
 */
import { BiovigilError, type TxClient } from '@biovigil/contracts';

/** Client SQL paramétré (client Prisma ou client de transaction Prisma). */
export interface SqlClient {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

/** Vrai si la valeur expose l'interface {@link SqlClient}. */
export function isSqlClient(value: unknown): value is SqlClient {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Partial<SqlClient>).$queryRawUnsafe === 'function' &&
    typeof (value as Partial<SqlClient>).$executeRawUnsafe === 'function'
  );
}

/** Convertit un `TxClient` du contrat en {@link SqlClient} ; lève `INVALID_STATE` sinon. */
export function asSqlTx(tx: TxClient | undefined): SqlClient {
  if (!isSqlClient(tx)) {
    throw new BiovigilError('INVALID_STATE', 'errors.db.transaction_required');
  }
  return tx;
}
