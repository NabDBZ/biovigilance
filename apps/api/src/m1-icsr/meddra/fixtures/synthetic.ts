/**
 * Accès au jeu de fichiers **SYNTHETIC — NOT MedDRA** (`synthetic-not-meddra/`) : fichiers ASCII
 * au format MSSO, codes fictifs `19999xxx`. Tests et démonstration seulement.
 *
 * @packageDocumentation
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MeddraLanguage } from '../model.js';
import { writeZip } from '../zip.js';

/** Dossier du jeu synthétique. */
export const SYNTHETIC_MEDDRA_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'synthetic-not-meddra',
);

/** Versions fictives disponibles. */
export const SYNTHETIC_MEDDRA_VERSIONS = ['29.1', '30.0'] as const;

/** Codes fictifs du jeu (plage 19999xxx). */
export const SYNTH_MEDDRA_CODES = {
  socNervous: 19999901,
  socHepato: 19999902,
  socGeneral: 19999903,
  hltConsciousness: 19999701,
  hltHeadaches: 19999704,
  hltTherapeutic: 19999703,
  ptDrowsiness: 19999001,
  ptLiverInflammation: 19999002,
  ptLackOfEffect: 19999003,
  ptHeadache: 19999004,
  ptOverdose: 19999005,
  lltSleepiness: 19999101,
  lltFeelingDrowsy: 19999102,
  lltHepatitis: 19999103,
  lltDrugIneffective: 19999104,
  lltHeadPain: 19999105,
  lltOldDrowsy: 19999106,
  lltDaytimeSleepiness: 19999107,
} as const;

/** Fichiers d'une version et d'une langue (nom → octets). */
export function syntheticMeddraFiles(
  version: (typeof SYNTHETIC_MEDDRA_VERSIONS)[number],
  language: MeddraLanguage,
): Map<string, Uint8Array> {
  const dir = path.join(SYNTHETIC_MEDDRA_DIR, version, language);
  return new Map(
    readdirSync(dir)
      .filter((f) => f.endsWith('.asc'))
      .map((f) => [f, new Uint8Array(readFileSync(path.join(dir, f)))]),
  );
}

/** Archive ZIP d'une version et d'une langue (comme un téléchargement MSSO). */
export function syntheticMeddraZip(
  version: (typeof SYNTHETIC_MEDDRA_VERSIONS)[number],
  language: MeddraLanguage,
): Uint8Array {
  const files = new Map(
    [...syntheticMeddraFiles(version, language)].map(([n, b]) => [`ascii/${n}`, b] as const),
  );
  return writeZip(files);
}
