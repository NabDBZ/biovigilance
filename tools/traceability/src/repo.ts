/**
 * Accès au dépôt : racine, liste des fichiers (git si disponible, sinon parcours du disque),
 * empreinte git d'un contenu (`git hash-object`, calculée sans git) et assemblage complet
 * (specs → REQ, tests → cas, JUnit → résultats).
 *
 * @packageDocumentation
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  gitBlobHash,
  moduleOfSpec,
  parseSpecRequirements,
  type ParsedRequirement,
  type SpecError,
} from './req-parser/index.js';
import {
  collectFromFile,
  isTestFile,
  matchJunit,
  parseJunit,
  type CollectedTestCase,
  type JunitCase,
  type TestResult,
} from './test-collector/index.js';
import type { SpecRef } from './matrix/index.js';

export { gitBlobHash } from './req-parser/index.js';

/**
 * Modules couverts par la barrière (M0 à M8 ; M8 inclus depuis la spec v0.2, 2026-11-29) et
 * fonction transverse `ia` (IA-01, rédaction assistée du RSA ; lot L8, 2026-12-04).
 */
export const DEFAULT_SCOPE = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'ia'] as const;

/** Specs lues : modules (`docs/specs/modules/M<n>_*.md`) et fonctions IA (`docs/specs/ia/IA-NN_*.md`). */
export const SPEC_PATH_RE = /^docs\/specs\/(?:modules\/M\d_[^/]+|ia\/IA-\d{2}_[^/]+)\.md$/;

/** Modules exclus du périmètre, avec le motif (aucun depuis l'activation de M8). */
export const DEFAULT_EXCLUDED: readonly { module: string; reason: string }[] = [];

/** Chemins jamais collectés (corpus de référence de l'outil, dépendances, sorties). */
export const IGNORED = [
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)\.next\//,
  /(^|\/)coverage\//,
  /^tools\/traceability\/test\/fixtures\//,
];

/** Racine du dépôt (dossier qui contient `pnpm-workspace.yaml`). */
export function findRepoRoot(start = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('Racine du dépôt introuvable (pnpm-workspace.yaml)');
    dir = parent;
  }
}

function walk(root: string, rel = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (entry.name.startsWith('.git') || entry.name === 'node_modules') continue;
    const p = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(root, p));
    else if (entry.isFile()) out.push(p);
  }
  return out;
}

/** Fichiers du dépôt (suivis et non ignorés), chemins relatifs avec `/`. */
export function listRepoFiles(root: string): string[] {
  let files: string[];
  try {
    files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter(Boolean);
  } catch {
    files = walk(root);
  }
  return files
    .filter((f) => !IGNORED.some((re) => re.test(f)))
    .filter((f) => existsSync(path.join(root, f)))
    .sort();
}

/** Lecture des specs de module. */
export interface SpecScan {
  requirements: ParsedRequirement[];
  specs: SpecRef[];
  errors: SpecError[];
}

/** Lit les specs `docs/specs/modules/M<n>_*.md` et `docs/specs/ia/IA-NN_*.md`. */
export function scanSpecs(
  root: string,
  files: readonly string[],
  scope: readonly string[] = DEFAULT_SCOPE,
): SpecScan {
  const out: SpecScan = { requirements: [], specs: [], errors: [] };
  const seen = new Map<string, string>();
  for (const f of files.filter((x) => SPEC_PATH_RE.test(x))) {
    const content = readFileSync(path.join(root, f), 'utf8');
    const blob = gitBlobHash(content);
    const parsed = parseSpecRequirements(f, content, blob);
    out.errors.push(...parsed.errors);
    for (const r of parsed.requirements) {
      const other = seen.get(r.code);
      if (other) {
        out.errors.push({ specPath: f, line: 0, message: `${r.code} déjà défini dans ${other}` });
        continue;
      }
      seen.set(r.code, f);
      out.requirements.push(r);
    }
    const module = moduleOfSpec(f) ?? 'unknown';
    out.specs.push({
      path: f,
      gitBlob: blob,
      module,
      inScope: scope.includes(module),
      requirements: parsed.requirements.length,
    });
  }
  return out;
}

/** Collecte les cas de test du dépôt. */
export function scanTests(root: string, files: readonly string[]): CollectedTestCase[] {
  const out: CollectedTestCase[] = [];
  for (const f of files.filter(isTestFile)) {
    out.push(...collectFromFile(f, readFileSync(path.join(root, f), 'utf8')));
  }
  return out;
}

/** Lit tous les rapports JUnit (`*.xml`) d'un dossier, récursivement. */
export function readJunitDir(dir: string): JunitCase[] {
  if (!existsSync(dir)) return [];
  const st = statSync(dir);
  const files = st.isDirectory()
    ? walk(dir)
        .filter((f) => f.endsWith('.xml'))
        .map((f) => path.join(dir, f))
    : [dir];
  return files.flatMap((f) => parseJunit(readFileSync(f, 'utf8')));
}

/** Résultats par cas (rapprochement JUnit). */
export function resultsFor(
  tests: readonly CollectedTestCase[],
  junit: readonly JunitCase[],
): Map<string, TestResult> {
  return matchJunit(tests, junit);
}
