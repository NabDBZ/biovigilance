/**
 * Verrouillage d'un paquet signé (lot M6-11 ; §3.4, §12 « Immuabilité », REQ-M6-036,
 * REQ-M6-037) : scellé du manifeste (SHA-256 du JSON canonique), vérification d'un manifeste
 * scellé contre les fichiers relus, date de conservation WORM (25 ans), décision de signabilité
 * à partir des constats en attente.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';

/** Durée de conservation des paquets et preuves (REQ-M6-036). */
export const M6_RETENTION_YEARS = 25;

/** Date de fin de conservation WORM (même jour, + 25 ans, UTC). */
export function wormRetainUntil(now: Date, years = M6_RETENTION_YEARS): string {
  return new Date(
    Date.UTC(now.getUTCFullYear() + years, now.getUTCMonth(), now.getUTCDate()),
  ).toISOString();
}

/** JSON canonique (clés triées, valeurs `undefined` omises). */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
}

/** Sceau d'un manifeste (SHA-256 du JSON canonique). */
export function sealManifest(manifest: unknown): string {
  return createHash('sha256').update(canonicalize(manifest)).digest('hex');
}

/** Fichier attendu par un manifeste. */
export interface SealedFile {
  path: string;
  sha256: string;
}

/** Écart entre un manifeste et les fichiers relus. */
export interface SealDiff {
  ok: boolean;
  missing: string[];
  altered: string[];
  unexpected: string[];
}

/** Compare les fichiers relus (chemin → SHA-256) au manifeste scellé. */
export function verifyAgainstManifest(
  manifestFiles: readonly SealedFile[],
  actual: ReadonlyMap<string, string>,
): SealDiff {
  const expected = new Map(manifestFiles.map((f) => [f.path, f.sha256]));
  const missing = [...expected.keys()].filter((p) => !actual.has(p));
  const altered = [...expected]
    .filter(([p, h]) => actual.has(p) && actual.get(p) !== h)
    .map(([p]) => p);
  const unexpected = [...actual.keys()].filter((p) => !expected.has(p));
  return {
    ok: !missing.length && !altered.length && !unexpected.length,
    missing,
    altered,
    unexpected,
  };
}

/** Motif de refus de signature. */
export type SignBlock = 'VALIDATION_ERRORS_PENDING' | 'WARNINGS_NOT_ACCEPTED' | 'NOT_VALIDATED';

/** Décision de signabilité (§3.1 étape 6 : une erreur bloque ; un avertissement exige une justification). */
export function signBlock(input: {
  status: string;
  validationRuns: number;
  errors: number;
  unacceptedWarnings: number;
}): SignBlock | undefined {
  if (input.status !== 'validated' || input.validationRuns === 0) return 'NOT_VALIDATED';
  if (input.errors > 0) return 'VALIDATION_ERRORS_PENDING';
  if (input.unacceptedWarnings > 0) return 'WARNINGS_NOT_ACCEPTED';
  return undefined;
}
