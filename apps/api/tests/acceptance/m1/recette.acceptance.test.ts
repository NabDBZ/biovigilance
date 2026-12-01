// Recette de M1 (lot M1-35) : `recette.feature`. Vérifie la couverture des exigences, la garde de
// chaque endpoint, le comportement de déclarabilité (REQ-M1-028) et la base réglementaire (E2D(R1)).
import 'reflect-metadata';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { M1_DEADLINE_RULES } from '@biovigil/contracts/m1';
import { buildHcMessage, loadHcProfileConfig, testOnlyXsdProvider } from '@biovigil/e2b';
import { describe, expect, it } from 'vitest';
import { PRUDENT_TRIAGE_FLAGS } from '../../../src/m1-icsr/common/flags.js';
import { M1_REGULATORY_BASIS, basisInForce } from '../../../src/m1-icsr/common/regulatory-basis.js';
import { declaredRoutes } from '../../../src/m1-icsr/auth/route-matrix.js';
import { M1_CONTROLLERS } from '../../../src/m1-icsr/m1-icsr.controllers.js';
import {
  M1_RULE_SET_VERSION,
  evaluateReportability,
  type ReportabilityFacts,
} from '../../../src/m1-icsr/rules/reportability-rules.js';
import { caseWithSections } from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const ROOT = new URL('../../../../../', import.meta.url).pathname;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.next') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(test|spec)\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** Exigences confirmées du §2 de la spec M1 (hors « à confirmer »). */
function confirmedReqs(): string[] {
  const spec = readFileSync(join(ROOT, 'docs/specs/modules/M1_cas_individuels.md'), 'utf8');
  return [
    ...spec.matchAll(
      /^\| (REQ-M1-\d{3}) \|.*\| (confirmé[^|]*|à confirmer[^|]*|\*\*à confirmer\*\*) \|$/gm,
    ),
  ]
    .filter((m) => (m[2] ?? '').startsWith('confirmé'))
    .map((m) => m[1] as string);
}

const base: ReportabilityFacts = {
  versionKind: 'initial',
  significantNewInfo: true,
  previouslyReportableToHc: false,
  previouslySubmittedToHc: false,
  previouslySerious: false,
  isSerious: true,
  isUnexpected: false,
  isDomestic: true,
  sourceNature: 'unsolicited',
  reasonablePossibility: false,
  hasBiomedSuspect: true,
  foreignLicensorBrand: false,
  foreignExcluded: false,
  unusualLackOfEfficacy: false,
  cvDatabaseOnly: false,
};
const hc = (f: Partial<ReportabilityFacts>) =>
  evaluateReportability({ ...base, ...f }, PRUDENT_TRIAGE_FLAGS).decisions.find(
    (d) => d.destination === 'HC_CV',
  );

describe('Recette de M1 (M1-35)', () => {
  it('@REQ-M1-001 Scénario: toute exigence confirmée est couverte et chaque endpoint est gardé', () => {
    const reqs = confirmedReqs();
    expect(reqs.length).toBeGreaterThan(35);
    const files = [
      ...walk(join(ROOT, 'apps/api/tests/acceptance/m1')),
      ...walk(join(ROOT, 'apps/api/src/m1-icsr')),
      ...walk(join(ROOT, 'apps/web/tests/e2e/m1')),
    ];
    const corpus = files.map((f) => readFileSync(f, 'utf8')).join('\n');
    const uncovered = reqs.filter(
      (r) => !new RegExp(`@${r}\\b|${r}\\b[^\\n]{0,3}[:)]`).test(corpus),
    );
    expect(uncovered, 'exigences confirmées sans test').toEqual([]);
    // Chaque scénario Gherkin est couvert par un fichier de test du même nom.
    const feats = readdirSync(join(ROOT, 'apps/api/tests/acceptance/m1')).filter((f) =>
      f.endsWith('.feature'),
    );
    for (const f of feats) {
      const t = f.replace('.feature', '.acceptance.test.ts');
      expect(readdirSync(join(ROOT, 'apps/api/tests/acceptance/m1')), f).toContain(t);
    }
    // Refus par défaut : aucun endpoint sans garde.
    expect(declaredRoutes(M1_CONTROLLERS as never).filter((d) => !d.access)).toEqual([]);
  });

  it('@REQ-M1-033 Scénario: les règles de déclaration paramétrées respectent les délais canadiens', () => {
    expect(M1_RULE_SET_VERSION).toMatch(/^m1-hc-reportability@\d+\.\d+\.\d+$/);
    // Chaque décision déclarable produit un code de règle du registre, à 15 jours civils.
    const codes = new Set<string>();
    for (const serious of [true, false])
      for (const unexpected of [true, false])
        for (const domestic of [true, false]) {
          const d = hc({ isSerious: serious, isUnexpected: unexpected, isDomestic: domestic });
          if (d?.required && d.ruleCode) codes.add(d.ruleCode);
        }
    expect([...codes].sort()).toEqual([
      'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
      'M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D',
    ]);
    for (const code of codes) {
      const rule = M1_DEADLINE_RULES.find((r) => r.code === code)!;
      expect(rule, code).toBeDefined();
      expect(JSON.stringify(rule.computation)).toMatch(/15/);
    }
    // Un suivi important relance l'horloge de 15 jours (nouveau jour 0), un amendement non.
    expect(hc({ versionKind: 'followup', previouslyReportableToHc: true })?.ruleCode).toBe(
      'M1_HC_SIGNIFICANT_FOLLOWUP_15D',
    );
    expect(
      hc({ versionKind: 'amendment', significantNewInfo: false, previouslyReportableToHc: true })
        ?.required ?? false,
    ).toBe(false);
  });

  it('@REQ-M1-038 Scénario: seul le schéma officiel ISO/HL7 27953-2 démontre la conformité', async () => {
    const fixture = JSON.parse(
      readFileSync(
        join(ROOT, 'packages/e2b/fixtures/synthetic/01-grave-ca-initial.canonical.json'),
        'utf8',
      ),
    ) as { messages: { icsr: unknown }[] };
    const cfg = loadHcProfileConfig({
      HC_CV_FORMAT: 'R3',
      HC_CV_SENDER_ID: 'BIOMED-SYNTH',
      HC_CV_RECEIVER_ID: 'HC-CVP-SIM',
    });
    const provider = testOnlyXsdProvider();
    expect(provider.official).toBe(false);
    const res = await buildHcMessage(
      {
        icsr: fixture.messages[0]!.icsr as never,
        batchNumber: 'BIO-E2B-SYNTH0001',
        messageNumber: 'SYNTH-MSG-1',
        generatedAt: '20270310150000+0000',
      },
      cfg,
      { xsd: provider },
    );
    // Un schéma de test n'est jamais présenté comme preuve de conformité ISO/HL7 27953-2:2011.
    expect(res.report.issues.map((i) => i.ruleId)).toContain('XSD-NOT-OFFICIAL');
    expect(res.report.issues.find((i) => i.ruleId === 'XSD-NOT-OFFICIAL')?.severity).toBe(
      'warning',
    );
    expect(res.xml).toContain('MCCI_IN200100UV01');
  });

  it('@REQ-M1-028 Scénario: non graves et graves prévus étrangers — conservés, pas déclarés en accéléré', async () => {
    // Non grave canadien ; grave prévu étranger : aucune déclaration accélérée exigée.
    expect(hc({ isSerious: false })?.required ?? false).toBe(false);
    expect(hc({ isSerious: true, isUnexpected: false, isDomestic: false })?.required ?? false).toBe(
      false,
    );
    // Contre-épreuve : grave canadien et grave imprévu étranger sont déclarés en accéléré.
    expect(hc({ isSerious: true })?.required).toBe(true);
    expect(hc({ isSerious: true, isUnexpected: true, isDomestic: false })?.required).toBe(true);
    // Les cas non déclarés en accéléré restent conservés (sommaire annuel, 25 ans).
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    expect((await t.repo.listCases()).map((c) => c.id)).toContain(st.case.id);
    expect((await t.cases.state(st.case.id)).case.status).toBe('data_entry');
  });

  it('@REQ-M1-042 Scénario: ICH E2D(R1) est appliquée depuis le 12 janvier 2026', () => {
    const e2d = M1_REGULATORY_BASIS.find((b) => b.code === 'ICH_E2D_R1')!;
    expect(e2d.inForceFrom).toBe('2026-01-12');
    expect(basisInForce('2026-01-11').map((b) => b.code)).not.toContain('ICH_E2D_R1');
    expect(basisInForce('2026-11-30').map((b) => b.code)).toContain('ICH_E2D_R1');
    // Ses effets sont testés : amendement sans jour 0 (015), annulation signée (016, 040).
    expect(e2d.reqs).toEqual(expect.arrayContaining(['REQ-M1-015', 'REQ-M1-016', 'REQ-M1-040']));
    for (const b of M1_REGULATORY_BASIS) expect(b.reqs.length).toBeGreaterThan(0);
  });
});
