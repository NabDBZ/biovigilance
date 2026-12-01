// M7-07 : matrice et barrière CI sur le corpus de référence (résultat attendu figé : OQ du
// générateur, M7 §12). Données synthétiques.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { main } from '../src/cli.js';
import { checkDeployGate } from '../src/deploy-gate.js';
import { OUTPUTS, generate } from '../src/generate.js';
import { buildMatrix, evaluateGate, toCsv, toMarkdown } from '../src/matrix/index.js';
import { parseSpecRequirements } from '../src/req-parser/index.js';
import { collectFromFeature } from '../src/test-collector/index.js';

// Appel de test écrit en deux morceaux : le collecteur du dépôt ne doit pas le relever ici.
const IT = ['i', 't'].join('');
const FIX = path.join(import.meta.dirname, 'fixtures/repo');
const dirs: string[] = [];

/** Copie le corpus dans un dossier jetable (hors git : parcours du disque). */
function copyFixture(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'biovigil-m7-trace-'));
  dirs.push(dir);
  cpSync(FIX, dir, { recursive: true });
  return dir;
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('matrice et barrière CI (M7-07)', () => {
  it('@REQ-M7-007 @REQ-M7-005 Scénario: Échec de la CI pour un REQ confirmé sans test', async () => {
    // Étant donné la spec M4 qui contient "REQ-M4-012" au statut "confirmé"
    // Et aucun fichier .feature étiqueté "@REQ-M4-012" (seulement un commentaire)
    const root = copyFixture();
    // Quand la CI exécute la synchronisation des exigences et des tests
    const res = await generate({ root, write: false });
    // Alors la barrière de traçabilité échoue avec "REQ-M4-012 non couvert"
    expect(res.gate.ok).toBe(false);
    expect(res.gate.failures).toEqual([
      { kind: 'uncovered_confirmed', code: 'REQ-M4-012', message: 'REQ-M4-012 non couvert' },
    ]);
  });

  it('@REQ-M7-007 résultat attendu figé sur le corpus de référence (statistiques, couverture)', async () => {
    const res = await generate({ root: copyFixture(), write: false, junitDir: 'junit' });
    const m = res.matrix;
    // M8 est dans le périmètre depuis la spec v0.2 (2026-11-29) : son REQ « hérité » compte.
    expect(m.stats).toEqual({
      reqTotal: 8,
      covered: 3,
      failing: 1,
      uncovered: 3,
      toConfirm: 2,
      confirmed: 5,
      declaredOnly: 0,
      withdrawn: 1,
      derogated: 0,
      confirmedWithAnyTest: 4,
      confirmedWithExecutableTest: 4,
    });
    expect(
      Object.fromEntries(m.requirements.map((r) => [r.code, [r.coverage, r.inScope]])),
    ).toEqual({
      'REQ-M4-010': ['covered', true],
      'REQ-M4-011': ['covered', true],
      'REQ-M4-012': ['uncovered', true],
      'REQ-M4-013': ['failing', true],
      'REQ-M4-014': ['uncovered', true],
      'REQ-M4-015': ['withdrawn', true],
      'REQ-M4-020': ['covered', true],
      'REQ-M8-001': ['uncovered', true],
    });
    expect(m.scope.excluded).toEqual([]);
    expect(m.specs.map((s) => [s.path, s.requirements, s.inScope])).toEqual([
      ['docs/specs/modules/M4_reference.md', 7, true],
      ['docs/specs/modules/M8_reference.md', 1, true],
    ]);
    // Avec JUnit : le test en échec de REQ-M4-013 fait échouer la barrière.
    expect(res.gate.failures.map((f) => [f.kind, f.code])).toEqual([
      ['failing_tests', 'REQ-M4-013'],
      ['uncovered_confirmed', 'REQ-M4-012'],
    ]);
    expect(res.testsSync.testCases).toHaveLength(7);
    expect(res.requirementsSync.specFiles.map((s) => s.path)).toHaveLength(2);
  });

  it('@REQ-M7-015 cliquet des dérogations ; mode strict ; écriture des sorties', async () => {
    const root = copyFixture();
    const init = await generate({ root, initDerogations: true });
    expect(init.gate.ok).toBe(true);
    expect(init.written.sort()).toEqual(
      [OUTPUTS.csv, OUTPUTS.derogations, OUTPUTS.json, OUTPUTS.report].sort(),
    );
    const derog = JSON.parse(readFileSync(path.join(root, OUTPUTS.derogations), 'utf8'));
    expect(derog.derogations.map((d: { code: string }) => d.code)).toEqual(['REQ-M4-012']);
    expect((await generate({ root, write: false })).gate.ok).toBe(true);
    // Barrière de déploiement : aucune dérogation admise.
    expect(
      (await generate({ root, write: false, strict: true })).gate.failures.map((f) => f.code),
    ).toEqual(['REQ-M4-012']);
    // Le REQ devient couvert : la dérogation devient une erreur (la liste ne peut que diminuer).
    writeFileSync(
      path.join(root, 'packages/x/test/pertes.test.ts'),
      `${IT}('REQ-M4-012 : pénurie déclarée', () => {});\n`,
    );
    const after = await generate({ root, write: false });
    expect(after.gate.failures.map((f) => [f.kind, f.code])).toEqual([
      ['derogation_obsolete', 'REQ-M4-012'],
    ]);
    const pruned = await generate({ root, pruneDerogations: true });
    expect(pruned.gate.ok).toBe(true);
    expect(
      JSON.parse(readFileSync(path.join(root, OUTPUTS.derogations), 'utf8')).derogations,
    ).toEqual([]);
    const report = readFileSync(path.join(root, OUTPUTS.report), 'utf8');
    expect(report).toContain('REQ confirmés couverts par au moins un test : 5 / 5 (100.0 %)');
  });

  it('@REQ-M7-005 un REQ disparu sans retrait explicite ou un REQ inconnu fait échouer la CI', async () => {
    const root = copyFixture();
    await generate({ root, initDerogations: true });
    const spec = path.join(root, 'docs/specs/modules/M4_reference.md');
    writeFileSync(spec, readFileSync(spec, 'utf8').replace(/^\| REQ-M4-020 .*$/m, ''));
    writeFileSync(
      path.join(root, 'packages/x/test/inconnu.test.ts'),
      `${IT}('REQ-M4-777 x', f);\n`,
    );
    const res = await generate({ root });
    expect(res.gate.failures.map((f) => [f.kind, f.code])).toEqual([
      ['requirement_disappeared', 'REQ-M4-020'],
      ['unknown_requirement', 'REQ-M4-020'],
      ['unknown_requirement', 'REQ-M4-020'],
      ['unknown_requirement', 'REQ-M4-777'],
    ]);
    // Le fichier machine n'est pas réécrit : la disparition reste détectée au passage suivant.
    expect((await generate({ root, write: false })).gate.failures[0]!.kind).toBe(
      'requirement_disappeared',
    );
  });

  it('sorties CSV et Markdown ; dérogation sur un REQ inconnu', async () => {
    const { requirements } = parseSpecRequirements(
      'docs/specs/modules/M4_reference.md',
      readFileSync(path.join(FIX, 'docs/specs/modules/M4_reference.md'), 'utf8'),
      'd'.repeat(40),
    );
    const feature = 'apps/api/tests/acceptance/m4/rappels.feature';
    const tests = collectFromFeature(feature, readFileSync(path.join(FIX, feature), 'utf8'));
    const m = buildMatrix({ requirements, tests, specs: [], scopeModules: ['m4'] });
    expect(m.requirements.find((r) => r.code === 'REQ-M4-010')!.coverage).toBe('declared_only');
    const gate = evaluateGate(m, { derogations: [{ code: 'REQ-M4-999', reason: 'x' }] });
    expect(gate.failures.map((f) => f.kind)).toContain('derogation_obsolete');
    expect(gate.warnings[0]).toContain('seulement un scénario Gherkin');
    const csv = toCsv(m).split('\n');
    expect(csv[0]).toBe(
      'code,module,status,in_scope,coverage,derogation,test_count,executable_test_count,test_types,spec_path,spec_git_blob,tests',
    );
    expect(csv[1]).toMatch(/^REQ-M4-010,m4,confirmed,yes,declared_only,,3,0,acceptance,/);
    expect(toMarkdown(m, gate)).toContain('## Échecs de la barrière');
  });

  it('ligne de commande : generate (code de sortie, charges utiles) et commande inconnue', async () => {
    const root = copyFixture();
    const logs: string[] = [];
    const errs: string[] = [];
    const payload = path.join(root, 'payload');
    const code = await main(
      ['generate', '--root', root, '--no-write', '--payload', payload],
      (m) => logs.push(m),
      (m) => errs.push(m),
    );
    expect(code).toBe(1);
    expect(errs.join('\n')).toContain('[uncovered_confirmed] REQ-M4-012 non couvert');
    const body = JSON.parse(readFileSync(path.join(payload, 'tests-sync.json'), 'utf8'));
    expect(body.testCases.length).toBe(7);
    expect(
      await main(
        ['nope'],
        () => {},
        () => {},
      ),
    ).toBe(2);
    expect(
      await main(
        ['deploy-gate'],
        () => {},
        () => {},
      ),
    ).toBe(2);
  });
});

describe('barrière de déploiement (M7-10)', () => {
  const ok = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('@REQ-M7-001 refuse en cas de doute (statut HTTP, réponse invalide, réseau)', async () => {
    const base = { apiUrl: 'http://127.0.0.1:1/', releaseId: 'r1' };
    expect(
      await checkDeployGate({ ...base, fetchImpl: ok({ allowed: true, reasons: [] }) }),
    ).toEqual({
      allowed: true,
      reasons: [],
    });
    expect(
      await checkDeployGate({
        ...base,
        fetchImpl: ok({ allowed: false, reasons: ['vsr_not_approved'] }),
      }),
    ).toEqual({ allowed: false, reasons: ['vsr_not_approved'] });
    expect((await checkDeployGate({ ...base, fetchImpl: ok({}, 403) })).reasons).toEqual([
      'http_403',
    ]);
    expect((await checkDeployGate({ ...base, fetchImpl: ok({ allowed: 'yes' }) })).reasons).toEqual(
      ['invalid_response'],
    );
    const boom = (async () => {
      throw new Error('réseau');
    }) as unknown as typeof fetch;
    expect((await checkDeployGate({ ...base, token: 't', fetchImpl: boom })).reasons).toEqual([
      'unreachable',
    ]);
  });
});
