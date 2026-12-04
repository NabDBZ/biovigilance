/**
 * Générateur de la matrice de traçabilité et barrière CI (lot M7-07, M7 §3.1 étape 8, §12).
 *
 * Matrice : REQ ↔ spec (hachage git) ↔ tests ↔ résultats. Sorties : JSON (fichier machine,
 * déterministe : aucune date, seulement les empreintes des specs), CSV et Markdown (rapport
 * lisible). Le rendu DOCX/PDF-A signé passe par M0 `documents` (API M7 `/releases/:id/traceability`).
 *
 * Couverture d'un REQ :
 * - `covered` : au moins un test exécutable (Vitest, Playwright) le cite, aucun en échec ;
 * - `failing` : au moins un test exécutable qui le cite a échoué (rapport JUnit) ;
 * - `declared_only` : seul un scénario Gherkin le cite (aucun test exécutable) ;
 * - `uncovered` : aucun test ;
 * - `withdrawn` : retiré explicitement (aucun test exigé).
 *
 * Barrière CI (§12) — échec si :
 * 1. un REQ `confirmed` n'a **aucun test** (`uncovered`), sauf dérogation transitoire inscrite
 *    au registre des dérogations (cliquet : une dérogation devenue inutile est elle-même une
 *    erreur, la liste ne peut que diminuer) ; en mode strict (barrière de déploiement), aucune
 *    dérogation n'est admise ;
 * 2. un test cite un REQ inconnu ;
 * 3. un REQ du registre précédent disparaît sans retrait explicite ;
 * 4. une spec est mal formée ;
 * 5. un test exécutable qui cite un REQ `confirmed` a échoué (si des rapports JUnit sont fournis).
 *
 * @packageDocumentation
 */
import type { ParsedRequirement, ReqStatus, SpecError } from '../req-parser/index.js';
import type { CollectedTestCase, TestResult, TestType } from '../test-collector/index.js';

/** Couverture d'une exigence. */
export type Coverage = 'covered' | 'failing' | 'declared_only' | 'uncovered' | 'withdrawn';

/** Référence d'un test dans la matrice. */
export interface MatrixTestRef {
  key: string;
  type: TestType;
  executable: boolean;
  result: TestResult;
}

/** Ligne de la matrice. */
export interface MatrixRow {
  code: string;
  module: string;
  status: ReqStatus;
  statusRaw: string;
  inScope: boolean;
  basis: string;
  timing: string | null;
  sourceUrl: string;
  specPath: string;
  specGitBlob: string;
  coverage: Coverage;
  derogation: string | null;
  tests: MatrixTestRef[];
}

/** Statistiques (les 5 premiers champs = `M7TraceabilitySnapshot.stats`). */
export interface MatrixStats {
  reqTotal: number;
  covered: number;
  failing: number;
  uncovered: number;
  toConfirm: number;
  confirmed: number;
  declaredOnly: number;
  withdrawn: number;
  derogated: number;
  /** REQ confirmés couverts par au moins un test (exécutable ou Gherkin) / REQ confirmés. */
  confirmedWithAnyTest: number;
  /** REQ confirmés couverts par au moins un test exécutable / REQ confirmés. */
  confirmedWithExecutableTest: number;
}

/** Spec lue (empreinte figée par version, §3.1 étape 4). */
export interface SpecRef {
  path: string;
  gitBlob: string;
  module: string;
  inScope: boolean;
  requirements: number;
}

/** Matrice complète. */
export interface TraceabilityMatrix {
  schemaVersion: 1;
  generator: string;
  scope: { modules: string[]; excluded: { module: string; reason: string }[] };
  specs: SpecRef[];
  stats: MatrixStats;
  byModule: Record<string, MatrixStats>;
  requirements: MatrixRow[];
  /** Tests citant un REQ (triés par clé). */
  tests: (MatrixTestRef & { filePath: string; title: string; reqCodes: string[] })[];
}

/** Dérogation transitoire de la barrière CI. */
export interface Derogation {
  code: string;
  reason: string;
}

/** Registre des dérogations (`docs/validation/traceability/derogations.json`). */
export interface DerogationFile {
  description?: string;
  derogations: Derogation[];
}

/** Échec de la barrière. */
export interface GateFailure {
  kind:
    | 'uncovered_confirmed'
    | 'unknown_requirement'
    | 'requirement_disappeared'
    | 'derogation_obsolete'
    | 'failing_tests'
    | 'spec_error';
  code?: string;
  message: string;
}

/** Résultat de la barrière. */
export interface GateResult {
  ok: boolean;
  failures: GateFailure[];
  warnings: string[];
}

/** Entrées de la matrice. */
export interface MatrixInput {
  requirements: readonly ParsedRequirement[];
  tests: readonly CollectedTestCase[];
  results?: ReadonlyMap<string, TestResult>;
  specs: readonly SpecRef[];
  scopeModules: readonly string[];
  excluded?: readonly { module: string; reason: string }[];
  derogations?: readonly Derogation[];
  generator?: string;
}

function emptyStats(): MatrixStats {
  return {
    reqTotal: 0,
    covered: 0,
    failing: 0,
    uncovered: 0,
    toConfirm: 0,
    confirmed: 0,
    declaredOnly: 0,
    withdrawn: 0,
    derogated: 0,
    confirmedWithAnyTest: 0,
    confirmedWithExecutableTest: 0,
  };
}

function addToStats(s: MatrixStats, r: MatrixRow): void {
  s.reqTotal += 1;
  if (r.status === 'withdrawn') s.withdrawn += 1;
  if (r.status === 'to_confirm') s.toConfirm += 1;
  if (r.status === 'confirmed') {
    s.confirmed += 1;
    if (r.coverage !== 'uncovered') s.confirmedWithAnyTest += 1;
    if (r.coverage === 'covered' || r.coverage === 'failing') s.confirmedWithExecutableTest += 1;
  }
  if (r.coverage === 'covered') s.covered += 1;
  if (r.coverage === 'failing') s.failing += 1;
  if (r.coverage === 'uncovered') s.uncovered += 1;
  if (r.coverage === 'declared_only') s.declaredOnly += 1;
  if (r.derogation) s.derogated += 1;
}

/** Construit la matrice. */
export function buildMatrix(input: MatrixInput): TraceabilityMatrix {
  const scope = new Set(input.scopeModules);
  const byCode = new Map<string, MatrixTestRef[]>();
  const tests = [...input.tests]
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((t) => {
      const ref: MatrixTestRef = {
        key: t.key,
        type: t.type,
        executable: t.executable,
        result: input.results?.get(t.key) ?? 'not_run',
      };
      for (const c of t.reqCodes) {
        const list = byCode.get(c) ?? [];
        list.push(ref);
        byCode.set(c, list);
      }
      return { ...ref, filePath: t.filePath, title: t.title, reqCodes: t.reqCodes };
    });
  const derog = new Map((input.derogations ?? []).map((d) => [d.code, d.reason]));
  const rows: MatrixRow[] = [...input.requirements]
    .sort((a, b) => (a.code < b.code ? -1 : 1))
    .map((r) => {
      const refs = byCode.get(r.code) ?? [];
      const exec = refs.filter((t) => t.executable);
      let coverage: Coverage;
      if (r.status === 'withdrawn') coverage = 'withdrawn';
      else if (exec.some((t) => t.result === 'fail')) coverage = 'failing';
      else if (exec.length > 0) coverage = 'covered';
      else if (refs.length > 0) coverage = 'declared_only';
      else coverage = 'uncovered';
      return {
        code: r.code,
        module: r.module,
        status: r.status,
        statusRaw: r.statusRaw,
        inScope: scope.has(r.module),
        basis: r.basis,
        timing: r.timing,
        sourceUrl: r.sourceUrl,
        specPath: r.specPath,
        specGitBlob: r.specGitBlob,
        coverage,
        derogation:
          coverage === 'uncovered' && r.status === 'confirmed' ? (derog.get(r.code) ?? null) : null,
        tests: refs,
      };
    });
  const stats = emptyStats();
  const byModule: Record<string, MatrixStats> = {};
  for (const r of rows) {
    if (!r.inScope) continue;
    addToStats(stats, r);
    addToStats((byModule[r.module] ??= emptyStats()), r);
  }
  return {
    schemaVersion: 1,
    generator: input.generator ?? '@biovigil/tools-traceability',
    scope: { modules: [...input.scopeModules], excluded: [...(input.excluded ?? [])] },
    specs: [...input.specs].sort((a, b) => (a.path < b.path ? -1 : 1)),
    stats,
    byModule,
    requirements: rows,
    tests,
  };
}

/** Options de la barrière. */
export interface GateOptions {
  /** Registre précédent (fichier machine commité) : détection des disparitions. */
  previous?: readonly { code: string; status: ReqStatus }[];
  derogations?: readonly Derogation[];
  /** Mode strict (barrière de déploiement) : aucune dérogation. */
  strict?: boolean;
  specErrors?: readonly SpecError[];
  /** Vrai si des résultats JUnit ont été fournis. */
  hasResults?: boolean;
}

/** Évalue la barrière CI sur une matrice. */
export function evaluateGate(matrix: TraceabilityMatrix, opts: GateOptions = {}): GateResult {
  const failures: GateFailure[] = [];
  const warnings: string[] = [];
  for (const e of opts.specErrors ?? []) {
    failures.push({ kind: 'spec_error', message: `${e.specPath}:${e.line} — ${e.message}` });
  }
  const known = new Map(matrix.requirements.map((r) => [r.code, r]));
  for (const t of matrix.tests) {
    for (const c of t.reqCodes) {
      if (!known.has(c)) {
        failures.push({
          kind: 'unknown_requirement',
          code: c,
          message: `${c} inconnu (cité par ${t.key})`,
        });
      }
    }
  }
  for (const p of opts.previous ?? []) {
    if (!known.has(p.code) && p.status !== 'withdrawn') {
      failures.push({
        kind: 'requirement_disappeared',
        code: p.code,
        message: `${p.code} a disparu des specs sans retrait explicite (statut « retiré » ou code barré)`,
      });
    }
  }
  const derogations = new Map((opts.derogations ?? []).map((d) => [d.code, d]));
  for (const r of matrix.requirements) {
    if (!r.inScope || r.status !== 'confirmed') continue;
    if (r.coverage === 'uncovered') {
      if (opts.strict || !derogations.has(r.code)) {
        failures.push({
          kind: 'uncovered_confirmed',
          code: r.code,
          message: `${r.code} non couvert`,
        });
      }
    } else if (r.coverage === 'failing' && opts.hasResults) {
      failures.push({ kind: 'failing_tests', code: r.code, message: `${r.code} : test en échec` });
    } else if (r.coverage === 'declared_only') {
      warnings.push(`${r.code} : seulement un scénario Gherkin (aucun test exécutable)`);
    }
  }
  if (!opts.strict) {
    for (const d of derogations.values()) {
      const r = known.get(d.code);
      if (!r || !r.inScope || r.status !== 'confirmed') {
        failures.push({
          kind: 'derogation_obsolete',
          code: d.code,
          message: `dérogation ${d.code} sans objet (REQ inconnu, hors périmètre ou non confirmé) : la retirer`,
        });
      } else if (r.coverage !== 'uncovered') {
        failures.push({
          kind: 'derogation_obsolete',
          code: d.code,
          message: `dérogation ${d.code} devenue inutile (REQ couvert) : la retirer du registre`,
        });
      }
    }
  }
  failures.sort((a, b) =>
    a.kind === b.kind ? ((a.code ?? '') < (b.code ?? '') ? -1 : 1) : a.kind < b.kind ? -1 : 1,
  );
  return { ok: failures.length === 0, failures, warnings };
}

/** Sérialise la matrice en JSON déterministe. */
export function toJson(matrix: TraceabilityMatrix): string {
  return `${JSON.stringify(matrix, null, 2)}\n`;
}

function csvCell(v: string | number | null): string {
  const s = v === null ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Sérialise la matrice en CSV (une ligne par REQ). */
export function toCsv(matrix: TraceabilityMatrix): string {
  const head = [
    'code',
    'module',
    'status',
    'in_scope',
    'coverage',
    'derogation',
    'test_count',
    'executable_test_count',
    'test_types',
    'spec_path',
    'spec_git_blob',
    'tests',
  ];
  const lines = [head.join(',')];
  for (const r of matrix.requirements) {
    lines.push(
      [
        r.code,
        r.module,
        r.status,
        r.inScope ? 'yes' : 'no',
        r.coverage,
        r.derogation,
        r.tests.length,
        r.tests.filter((t) => t.executable).length,
        [...new Set(r.tests.map((t) => t.type))].sort().join('|'),
        r.specPath,
        r.specGitBlob,
        r.tests.map((t) => t.key).join(' | '),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

const pct = (n: number, d: number): string => (d === 0 ? '—' : `${((100 * n) / d).toFixed(1)} %`);

const COVERAGE_FR: Record<Coverage, string> = {
  covered: 'couvert',
  failing: 'en échec',
  declared_only: 'Gherkin seul',
  uncovered: '**non couvert**',
  withdrawn: 'retiré',
};

const STATUS_FR: Record<ReqStatus, string> = {
  confirmed: 'confirmé',
  to_confirm: 'à confirmer',
  withdrawn: 'retiré',
};

/** Rapport Markdown (FR) : synthèse, lacunes par module et matrice complète. */
export function toMarkdown(matrix: TraceabilityMatrix, gate?: GateResult): string {
  const s = matrix.stats;
  const out: string[] = [];
  out.push('# Matrice de traçabilité des exigences (REQ)');
  out.push('');
  out.push(
    '> Fichier généré par `pnpm --filter @biovigil/tools-traceability generate` (lots M7-05 à M7-07). Ne pas modifier à la main.',
  );
  out.push(
    '> Sources : tableaux §2 des specs (`docs/specs/modules/*.md`) et étiquettes `REQ-…` des tests (Gherkin `@REQ-…`, titres Vitest et Playwright). Fichiers machine : `docs/validation/traceability/matrix.json` et `matrix.csv`.',
  );
  out.push('');
  out.push('## Synthèse');
  out.push('');
  out.push(
    `- Périmètre : ${matrix.scope.modules.map((m) => m.toUpperCase()).join(', ')} — **${s.reqTotal} REQ** (${s.confirmed} confirmés, ${s.toConfirm} à confirmer, ${s.withdrawn} retirés).`,
  );
  for (const e of matrix.scope.excluded) {
    out.push(`- Hors périmètre : ${e.module.toUpperCase()} — ${e.reason}.`);
  }
  out.push(
    `- **REQ confirmés couverts par au moins un test : ${s.confirmedWithAnyTest} / ${s.confirmed} (${pct(s.confirmedWithAnyTest, s.confirmed)})** ; par un test exécutable : ${s.confirmedWithExecutableTest} / ${s.confirmed} (${pct(s.confirmedWithExecutableTest, s.confirmed)}).`,
  );
  out.push(
    `- Tous REQ : couverts ${s.covered}, en échec ${s.failing}, Gherkin seul ${s.declaredOnly}, non couverts ${s.uncovered} (dont ${s.derogated} sous dérogation transitoire).`,
  );
  out.push(`- Tests citant au moins un REQ : ${matrix.tests.length}.`);
  if (gate) {
    out.push(
      `- Barrière CI : **${gate.ok ? 'verte' : 'en échec'}** (${gate.failures.length} échec(s), ${gate.warnings.length} avertissement(s)).`,
    );
  }
  out.push('');
  out.push('## Par module');
  out.push('');
  out.push(
    '| Module | REQ | Confirmés | À confirmer | Couverts | Gherkin seul | Non couverts | Dérogations | Confirmés avec test |',
  );
  out.push('|---|---|---|---|---|---|---|---|---|');
  for (const [m, ms] of Object.entries(matrix.byModule).sort()) {
    out.push(
      `| ${m.toUpperCase()} | ${ms.reqTotal} | ${ms.confirmed} | ${ms.toConfirm} | ${ms.covered + ms.failing} | ${ms.declaredOnly} | ${ms.uncovered} | ${ms.derogated} | ${pct(ms.confirmedWithAnyTest, ms.confirmed)} |`,
    );
  }
  out.push('');
  if (gate && gate.failures.length > 0) {
    out.push('## Échecs de la barrière');
    out.push('');
    for (const f of gate.failures) out.push(`- \`${f.kind}\` — ${f.message}`);
    out.push('');
  }
  out.push('## REQ confirmés sans test');
  out.push('');
  const gaps = matrix.requirements.filter(
    (r) => r.inScope && r.status === 'confirmed' && r.coverage === 'uncovered',
  );
  if (gaps.length === 0) out.push('Aucun.');
  const byMod = new Map<string, string[]>();
  for (const r of gaps) byMod.set(r.module, [...(byMod.get(r.module) ?? []), r.code]);
  for (const [m, codes] of [...byMod.entries()].sort()) {
    out.push(`- **${m.toUpperCase()}** (${codes.length}) : ${codes.join(', ')}`);
  }
  out.push('');
  out.push('## Matrice');
  out.push('');
  out.push('| REQ | Statut | Couverture | Tests | Types | Spec (blob) |');
  out.push('|---|---|---|---|---|---|');
  for (const r of matrix.requirements.filter((x) => x.inScope)) {
    const types = [...new Set(r.tests.map((t) => t.type))].sort().join(', ');
    const n = r.tests.length;
    const exec = r.tests.filter((t) => t.executable).length;
    out.push(
      `| ${r.code} | ${STATUS_FR[r.status]} | ${COVERAGE_FR[r.coverage]}${r.derogation ? ' (dérogation)' : ''} | ${n === 0 ? '0' : `${n} (${exec} exéc.)`} | ${types || '—'} | \`${r.specPath.replace(/^docs\/specs\/(?:modules\/)?/, '')}\` (${r.specGitBlob.slice(0, 8)}) |`,
    );
  }
  out.push('');
  return out.join('\n');
}
