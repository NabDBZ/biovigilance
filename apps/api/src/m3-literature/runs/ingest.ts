/**
 * Point d'entrée des notices récupérées par une exécution (API ou import) : le dédoublonnage
 * (lot M3-07) rattache chaque notice à un article canonique et consigne la notice par exécution.
 *
 * @packageDocumentation
 */
import type { TxRequestContext } from '@biovigil/contracts';
import type { ParsedRecord } from '../connectors/record.js';
import type { RunRow } from '../store/model.js';

/** Bilan de l'ingestion d'un lot. */
export interface IngestResult {
  newCount: number;
  duplicateCount: number;
}

/** Ingestion des notices d'une exécution. */
export interface M3RecordIngestor {
  ingest(
    tctx: TxRequestContext,
    run: RunRow,
    records: readonly ParsedRecord[],
    opts?: { receivedByContractorAt?: string; contractorPartnerId?: string },
  ): Promise<IngestResult>;
}

/** Ingestion de comptage seulement (avant le dédoublonnage). */
export const COUNT_ONLY_INGESTOR: M3RecordIngestor = {
  async ingest(_tctx, _run, records) {
    return { newCount: records.length, duplicateCount: 0 };
  },
};
