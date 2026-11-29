/**
 * Travailleur de M5 : moteur des connecteurs de veille et connecteurs livrés (S01, S09, S11).
 *
 * Aucun registre de modules n'existe encore dans `apps/worker` (le travailleur n'assemble que M0) :
 * le branchement de la file `m5-ingestion` (BullMQ, verrou par source) se fera par une ligne dans
 * ce registre quand il existera (signalé dans le rapport du lot M5-07).
 *
 * @packageDocumentation
 */
import { DpdApiConnector } from './connectors/dpd_api/connector.js';
import { GazetteConnector } from './connectors/gazette/connector.js';
import { RecallsConnector } from './connectors/recalls/connector.js';
import type { SourceConnector } from './runner/types.js';

export * from './runner/types.js';
export * from './runner/runner.js';
export { DpdApiConnector, GazetteConnector, RecallsConnector };

/** Catalogue des sources livrées, **désactivées par défaut** (QO-57). */
export const M5_SOURCE_CATALOG = [
  {
    code: 'S01',
    connectorKey: 'dpd_api',
    name: 'API de la BDPP',
    baseUrl: 'https://health-products.canada.ca/api/drug/',
    enabled: false,
  },
  {
    code: 'S09',
    connectorKey: 'recalls',
    name: 'Rappels et avis de sécurité',
    baseUrl: 'https://recalls-rappels.canada.ca/',
    enabled: false,
  },
  {
    code: 'S11',
    connectorKey: 'gazette',
    name: 'Gazette du Canada',
    baseUrl: 'https://www.gazette.gc.ca/rss/',
    enabled: false,
  },
] as const;

/** Fabrique d'un connecteur par clé (enregistrement par configuration). */
export function connectorFor(key: string): SourceConnector<unknown, unknown> | undefined {
  const all: Record<string, () => SourceConnector<never, unknown>> = {
    dpd_api: () => new DpdApiConnector() as never,
    recalls: () => new RecallsConnector() as never,
    gazette: () => new GazetteConnector() as never,
  };
  return all[key]?.() as SourceConnector<unknown, unknown> | undefined;
}
