/**
 * Assemblage de `generate` : specs → registre, tests → cas, JUnit → résultats, matrice, barrière
 * et écriture des sorties (rapport, JSON, CSV, dérogations).
 *
 * @packageDocumentation
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildMatrix,
  evaluateGate,
  toCsv,
  toJson,
  toMarkdown,
  type DerogationFile,
  type GateResult,
  type TraceabilityMatrix,
} from './matrix/index.js';
import {
  DEFAULT_EXCLUDED,
  DEFAULT_SCOPE,
  findRepoRoot,
  listRepoFiles,
  readJunitDir,
  resultsFor,
  scanSpecs,
  scanTests,
} from './repo.js';

/** Chemins des sorties (relatifs à la racine du dépôt). */
export const OUTPUTS = {
  report: 'docs/validation/matrice.md',
  json: 'docs/validation/traceability/matrix.json',
  csv: 'docs/validation/traceability/matrix.csv',
  derogations: 'docs/validation/traceability/derogations.json',
} as const;

/** Options de `generate`. */
export interface GenerateOptions {
  root?: string;
  junitDir?: string;
  strict?: boolean;
  write?: boolean;
  initDerogations?: boolean;
  /** Retire les dérogations devenues inutiles (n'en ajoute jamais). */
  pruneDerogations?: boolean;
  scope?: readonly string[];
}

/** Corps de `POST /api/v1/m7/requirements/sync`. */
export interface RequirementsSyncPayload {
  specFiles: { path: string; gitBlob: string; content: string }[];
}

/** Corps de `POST /api/v1/m7/tests/sync`. */
export interface TestsSyncPayload {
  commitSha: string;
  testCases: { key: string; type: string; filePath: string; title: string; reqCodes: string[] }[];
  junitReports: never[];
}

/** Résultat de `generate`. */
export interface GenerateResult {
  matrix: TraceabilityMatrix;
  gate: GateResult;
  requirementsSync: RequirementsSyncPayload;
  testsSync: TestsSyncPayload;
  written: string[];
}

function commitSha(root: string): string {
  const env = process.env.GITHUB_SHA;
  if (env && /^[0-9a-f]{40}$/.test(env)) return env;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '0'.repeat(40);
  }
}

function readJson<T>(file: string): T | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined;
}

/**
 * Écrit une sortie, mise en forme par Prettier (configuration du dépôt) pour que
 * `pnpm format:check` reste vert sur les fichiers générés.
 */
async function writeFile(
  root: string,
  rel: string,
  content: string,
  written: string[],
): Promise<void> {
  const abs = path.join(root, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  let out = content;
  try {
    const prettier = await import('prettier');
    const config = (await prettier.resolveConfig(abs)) ?? {};
    out = await prettier.format(content, { ...config, filepath: abs });
  } catch {
    // Prettier absent : sortie brute (déterministe).
  }
  writeFileSync(abs, out);
  written.push(rel);
}

/** Exécute la génération. */
export async function generate(opts: GenerateOptions = {}): Promise<GenerateResult> {
  const root = opts.root ? path.resolve(opts.root) : findRepoRoot();
  const scope = opts.scope ?? DEFAULT_SCOPE;
  const files = listRepoFiles(root);
  const specs = scanSpecs(root, files, scope);
  const tests = scanTests(root, files);
  const junit = opts.junitDir ? readJunitDir(path.resolve(root, opts.junitDir)) : [];
  const results = resultsFor(tests, junit);
  const derogFile = readJson<DerogationFile>(path.join(root, OUTPUTS.derogations));
  const previous = readJson<TraceabilityMatrix>(path.join(root, OUTPUTS.json));
  const build = (derogations: DerogationFile['derogations']) =>
    buildMatrix({
      requirements: specs.requirements,
      tests,
      results,
      specs: specs.specs,
      scopeModules: scope,
      excluded: DEFAULT_EXCLUDED.filter((e) => !scope.includes(e.module)),
      derogations: opts.strict ? [] : derogations,
    });
  let derogations = derogFile?.derogations ?? [];
  const written: string[] = [];
  if (opts.initDerogations || opts.pruneDerogations) {
    const first = build([]);
    const gaps = new Map(
      first.requirements
        .filter((r) => r.inScope && r.status === 'confirmed' && r.coverage === 'uncovered')
        .map((r) => [r.code, r.module]),
    );
    derogations = opts.initDerogations
      ? [...gaps].map(([code, module]) => ({
          code,
          reason: `Lot du module ${module.toUpperCase()} non livré au rapport initial (M7-07, 2026-11-29)`,
        }))
      : derogations.filter((d) => gaps.has(d.code));
    const file: DerogationFile = {
      description:
        derogFile?.description ??
        'Dérogations transitoires de la barrière CI (cliquet) : REQ confirmés encore sans test au rapport initial. Une dérogation devenue inutile fait échouer la CI (retrait : `generate --prune-derogations`) ; aucune nouvelle entrée sans accord de l’AQ (changement M7-13). La barrière de déploiement (mode strict) les ignore.',
      derogations,
    };
    if (opts.write !== false) {
      await writeFile(root, OUTPUTS.derogations, `${JSON.stringify(file, null, 2)}\n`, written);
    }
  }
  const matrix = build(derogations);
  const gate = evaluateGate(matrix, {
    previous: previous?.requirements ?? [],
    derogations,
    strict: opts.strict ?? false,
    specErrors: specs.errors,
    hasResults: junit.length > 0,
  });
  if (opts.write !== false) {
    await writeFile(root, OUTPUTS.report, toMarkdown(matrix, gate), written);
    if (gate.ok || !previous) {
      await writeFile(root, OUTPUTS.json, toJson(matrix), written);
      await writeFile(root, OUTPUTS.csv, toCsv(matrix), written);
    }
  }
  const sha = commitSha(root);
  return {
    matrix,
    gate,
    requirementsSync: {
      specFiles: specs.specs.map((s) => ({
        path: s.path,
        gitBlob: s.gitBlob,
        content: readFileSync(path.join(root, s.path), 'utf8'),
      })),
    },
    testsSync: {
      commitSha: sha,
      testCases: tests.map((t) => ({
        key: t.key.slice(0, 500),
        type: t.type,
        filePath: t.filePath,
        title: t.title.slice(0, 1000),
        reqCodes: t.reqCodes,
      })),
      junitReports: [],
    },
    written,
  };
}
