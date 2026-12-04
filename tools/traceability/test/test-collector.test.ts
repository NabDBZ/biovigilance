// M7-06 : collecteur de tests sur le corpus de référence (rapprochement exact). Données synthétiques.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  collectFromFeature,
  collectFromFile,
  collectFromTsTest,
  isTestFile,
  matchJunit,
  parseJunit,
  reqCodesIn,
  testTypeOf,
} from '../src/test-collector/index.js';

// Appels de test écrits en morceaux : le collecteur du dépôt ne doit pas les relever ici.
const IT = ['i', 't'].join('');
const TEST = ['te', 'st'].join('');
const FIX = path.join(import.meta.dirname, 'fixtures/repo');
const read = (p: string) => readFileSync(path.join(FIX, p), 'utf8');
const FEATURE = 'apps/api/tests/acceptance/m4/rappels.feature';
const ACCEPT = 'apps/api/tests/acceptance/m4/rappels.acceptance.test.ts';
const UNIT = 'packages/x/test/seuil.test.ts';

describe('collecteur de tests (M7-06)', () => {
  it('@REQ-M7-007 Gherkin : étiquettes du scénario et de la fonctionnalité, pas les commentaires', () => {
    const cases = collectFromFeature(FEATURE, read(FEATURE));
    expect(cases.map((c) => [c.title, c.reqCodes, c.executable, c.type, c.line])).toEqual([
      [
        'Scénario: Stratégie de rappel en 72 h',
        ['REQ-M4-010', 'REQ-M4-011'],
        false,
        'acceptance',
        7,
      ],
      ['Scénario: Avis à Santé Canada en 24 h', ['REQ-M4-010'], false, 'acceptance', 12],
      ['Plan du scénario: Pertes et vols', ['REQ-M4-010', 'REQ-M4-020'], false, 'acceptance', 16],
    ]);
    expect(cases[0]!.key).toBe(`${FEATURE}::Scénario: Stratégie de rappel en 72 h`);
  });

  it('@REQ-M7-007 Vitest : titres de describe, it, test (modificateurs, multiligne, [REQ-…])', () => {
    const acc = collectFromTsTest(ACCEPT, read(ACCEPT));
    expect(acc.map((c) => [c.title, c.reqCodes, c.type])).toEqual([
      [
        '@REQ-M4-010 @REQ-M4-011 Scénario: Stratégie de rappel en 72 h',
        ['REQ-M4-010', 'REQ-M4-011'],
        'acceptance',
      ],
      ['[REQ-M4-020] Scénario: Pertes et vols', ['REQ-M4-020'], 'acceptance'],
    ]);
    const unit = collectFromTsTest(UNIT, read(UNIT));
    expect(unit.map((c) => [c.key, c.type, c.executable])).toEqual([
      [`${UNIT}::describe::seuil (REQ-M4-013)`, 'unit', true],
      [`${UNIT}::test::REQ-M4-013 : seuil d'une perte %s`, 'unit', true],
    ]);
  });

  it('clés uniques pour des titres répétés ; types d’après le chemin', () => {
    const src = `${IT}('REQ-M1-001 a', f);\n${IT}('REQ-M1-001 a', f);\n${TEST}.concurrent(\`REQ-M1-002 b\`, f);`;
    expect(collectFromTsTest('x.test.ts', src).map((c) => c.key)).toEqual([
      'x.test.ts::it::REQ-M1-001 a',
      'x.test.ts::it::REQ-M1-001 a#2',
      'x.test.ts::test::REQ-M1-002 b',
    ]);
    expect(testTypeOf('apps/web/e2e/a.spec.ts')).toBe('e2e');
    expect(testTypeOf('tools/iq/test/a.test.ts')).toBe('iq');
    expect(testTypeOf('packages/a/test/a.test.ts')).toBe('unit');
    expect(isTestFile('a.feature')).toBe(true);
    expect(isTestFile('a.spec.tsx')).toBe(true);
    expect(isTestFile('a.ts')).toBe(false);
    expect(collectFromFile('a.feature', '@REQ-M1-001\nScenario: x')).toHaveLength(1);
    expect(reqCodesIn('REQ-M1-002 REQ-M1-001 REQ-M1-002 REQ-M9-001')).toEqual([
      'REQ-M1-001',
      'REQ-M1-002',
    ]);
  });

  it('@REQ-M7-007 codes REQ-IA-NNN de la fonction transverse IA (titres et étiquettes Gherkin)', () => {
    expect(reqCodesIn('@REQ-IA-002 [REQ-M2-001] REQ-IA-001 REQ-IB-001 REQ-IA-01')).toEqual([
      'REQ-IA-001',
      'REQ-IA-002',
      'REQ-M2-001',
    ]);
    const src = `${IT}('@REQ-IA-005 @REQ-IA-004 Scénario: chiffres', f);`;
    expect(collectFromTsTest('apps/api/tests/acceptance/ia/a.acceptance.test.ts', src)).toEqual([
      expect.objectContaining({ reqCodes: ['REQ-IA-004', 'REQ-IA-005'], type: 'acceptance' }),
    ]);
    const feat = collectFromFeature(
      'a.feature',
      '@REQ-IA-003\nFonctionnalité: x\n@REQ-IA-001\nScénario: y',
    );
    expect(feat[0]?.reqCodes).toEqual(['REQ-IA-001', 'REQ-IA-003']);
  });

  it('@REQ-M7-009 JUnit : résultats et rapprochement exact (le pire résultat l’emporte)', () => {
    const junit = parseJunit(read('junit/vitest.xml'));
    expect(junit.map((j) => j.result)).toEqual(['pass', 'not_run', 'fail']);
    expect(junit[2]!.name).toBe("seuil (REQ-M4-013) > REQ-M4-013 : seuil d'une perte 1");
    const cases = [
      ...collectFromTsTest(ACCEPT, read(ACCEPT)),
      ...collectFromTsTest(UNIT, read(UNIT)),
    ];
    const res = matchJunit(cases, junit);
    expect(Object.fromEntries(res)).toEqual({
      [`${ACCEPT}::it::@REQ-M4-010 @REQ-M4-011 Scénario: Stratégie de rappel en 72 h`]: 'pass',
      [`${ACCEPT}::it::[REQ-M4-020] Scénario: Pertes et vols`]: 'not_run',
      [`${UNIT}::describe::seuil (REQ-M4-013)`]: 'fail',
    });
    expect(parseJunit('<testcase name="a &amp; &#233;" classname="c"><error/></testcase>')).toEqual(
      [{ classname: 'c', name: 'a & é', result: 'fail' }],
    );
  });
});
