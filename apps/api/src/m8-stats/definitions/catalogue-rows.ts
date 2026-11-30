/**
 * Lignes de définition approuvées tirées du catalogue (version 1) : jeux de démonstration et
 * tests. En production, chaque définition est approuvée par la QA (`DefinitionService`) ; ces
 * lignes ne remplacent jamais la signature (le document signé et l'événement manquent).
 *
 * @packageDocumentation
 */
import { M8_METRIC_CATALOGUE } from '@biovigil/contracts/m8';
import { definitionHash } from '../metrics/definitions.js';
import type { DefinitionRow } from '../store/store.js';

/** Lignes `approved` (version 1 du catalogue) pour les codes demandés (tous par défaut). */
export function approvedCatalogueRows(
  createdBy: string,
  at: Date,
  idOf: (code: string) => string,
  codes?: readonly string[],
): DefinitionRow[] {
  return M8_METRIC_CATALOGUE.filter((d) => !codes || codes.includes(d.code)).map((d) => ({
    id: idOf(d.code),
    code: d.code,
    version: d.version,
    status: 'approved' as const,
    hashSha256: definitionHash(d),
    texts: {
      title: d.title,
      formula: d.formula,
      exclusions: d.exclusions,
      ...(d.method ? { method: d.method } : {}),
    },
    approvedAt: at,
    createdBy,
    createdAt: at,
  }));
}
