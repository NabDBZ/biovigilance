/**
 * Chargement du jeu fixe `fixture-kpi@1` (`packages/db/seed/m8/fixture-kpi.json`, REQ-M8-004).
 * Lu par chemin de fichier (le paquet `@biovigil/db` n'exporte pas ses jeux d'amorçage).
 *
 * @packageDocumentation
 */
import { readFileSync } from 'node:fs';
import type { M8Fact } from '@biovigil/contracts/m8';

/** Jeu fixe : référence, période, `asOf` et faits. */
export interface KpiFixture {
  ref: string;
  period: { from: string; to: string; asOf: string };
  facts: M8Fact[];
}

/** Charge le jeu fixe de calcul des indicateurs. */
export function loadKpiFixture(): KpiFixture {
  const url = new URL('../../../../../packages/db/seed/m8/fixture-kpi.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as KpiFixture;
}
