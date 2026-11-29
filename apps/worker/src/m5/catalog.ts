/**
 * Catalogue des sources de M5 (spec §11.1) et enregistrement des connecteurs par clé
 * (configuration seulement : ajouter une source ne modifie pas le moteur commun).
 *
 * Toutes les sources sont **désactivées par défaut** (QO-57) : leur activation passe par
 * `PATCH /sources/:code` (administration, demande de changement de M0).
 *
 * @packageDocumentation
 */
import { DpdApiConnector } from './connectors/dpd_api/connector.js';
import { GazetteConnector } from './connectors/gazette/connector.js';
import { RecallsConnector } from './connectors/recalls/connector.js';
import type { SourceConnector } from './runner/types.js';

/** Entrée du catalogue. */
export interface M5CatalogEntry {
  code: string;
  connectorKey: string;
  name: string;
  baseUrl: string;
  enabled: false;
}

/** Catalogue des sources livrées, **désactivées par défaut** (QO-57). */
export const M5_SOURCE_CATALOG: readonly M5CatalogEntry[] = [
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
];

const FACTORIES: Record<string, () => SourceConnector<never, unknown>> = {
  dpd_api: () => new DpdApiConnector() as never,
  recalls: () => new RecallsConnector() as never,
  gazette: () => new GazetteConnector() as never,
};

/** Fabrique d'un connecteur par clé (enregistrement par configuration). */
export function connectorFor(key: string): SourceConnector<unknown, unknown> | undefined {
  return FACTORIES[key]?.() as SourceConnector<unknown, unknown> | undefined;
}

/** Clés des connecteurs enregistrés. */
export function connectorKeys(): string[] {
  return Object.keys(FACTORIES);
}
