import { describe, expect, it } from 'vitest';
import {
  EVENT_REGISTRY,
  RULE_CODE_REGISTRY,
  checkRegistryIntegrity,
  findRegisteredRule,
} from '../../../packages/contracts/src/registry/index.js';
import { readRegistryMarkdown } from '../src/generate.js';
import { lintRegistrySync } from '../src/lint.js';
import { expandCodes, parseRuleRegistry, splitRow } from '../src/parse-registry.js';

const MODULES = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const;

describe('registre des règles (04 §2)', () => {
  it('reproduit la synthèse du §2 : lignes et lignes actives par module', () => {
    // « Par module (lignes / actives) : M0 10 / 6 ; M1 18 / 18 ; M2 29 / 29 ; M3 11 / 11 ;
    //   M4 41 / 40 ; M5 22 / 22 ; M6 11 / 11 ; M7 22 / 21 » (actives = non retirées).
    const expected = {
      m0: [10, 6],
      m1: [18, 18],
      m2: [29, 29],
      m3: [11, 11],
      m4: [41, 40],
      m5: [22, 22],
      m6: [11, 11],
      m7: [22, 21],
    };
    for (const m of MODULES) {
      const rows = new Map<number, string>();
      for (const r of RULE_CODE_REGISTRY.filter((x) => x.module === m)) rows.set(r.row, r.status);
      const active = [...rows.values()].filter((s) => s !== 'retired').length;
      expect([rows.size, active], m).toEqual(expected[m]);
    }
  });

  it('164 lignes, 6 retirées, 4 classes de conservation, 2 barrières, 152 lignes datées', () => {
    const byRow = new Map<number, string>();
    for (const r of RULE_CODE_REGISTRY) byRow.set(r.row, r.status);
    const count = (s: string) => [...byRow.values()].filter((x) => x === s).length;
    expect(byRow.size).toBe(164);
    expect(count('retired')).toBe(6);
    expect(count('retention_class')).toBe(4);
    expect(count('barrier')).toBe(2);
    expect(count('active')).toBe(152);
  });

  it('les lignes groupées sont développées (M4 rapports préliminaires, M5 RAMQ H1/H2)', () => {
    expect(expandCodes('`M4_RECALL_PRELIM_REPORT_T1_5BD / _T2_10BD / _T3_15BD`')).toEqual([
      'M4_RECALL_PRELIM_REPORT_T1_5BD',
      'M4_RECALL_PRELIM_REPORT_T2_10BD',
      'M4_RECALL_PRELIM_REPORT_T3_15BD',
    ]);
    expect(findRegisteredRule('M5_RAMQ_STATS_H2')?.row).toBe(125);
    // Gabarit : une instance est reconnue par son préfixe.
    expect(findRegisteredRule('M5_HC_CLOCK_NOC_300')?.isPattern).toBe(true);
    expect(RULE_CODE_REGISTRY).toHaveLength(167);
  });

  it('les jours ouvrables gardent la mention « civils par défaut »', () => {
    for (const r of RULE_CODE_REGISTRY.filter((x) => x.shape === 'business_days')) {
      expect(r.computation, r.code).toContain('civils par défaut');
    }
  });

  it('le registre est intègre (préfixes, unicité, émetteurs)', () => {
    expect(checkRegistryIntegrity()).toEqual([]);
  });

  it('détecte un préfixe faux et un doublon', () => {
    const base = RULE_CODE_REGISTRY[4]!;
    const issues = checkRegistryIntegrity(
      [
        { ...base, code: 'M2_WRONG', module: 'm4' },
        { ...base, code: 'CORE_X' },
        { ...base, code: 'CORE_X' },
      ],
      [],
    );
    expect(issues.map((i) => i.code).sort()).toEqual(['RULE_DUPLICATE', 'RULE_PREFIX']);
  });

  it('refuse une forme de calcul inconnue', () => {
    const md =
      '## 2. Registre\n\n| # | RULE_CODE | Module | Jour 0 | Délai | Forme | Base | REQ |\n|---|---|---|---|---|---|---|---|\n| 1 | `M1_X` | M1 | a | b | weeks | c | — |\n\n## 3. Fin\n';
    expect(() => parseRuleRegistry(md)).toThrow(/forme de calcul inconnue/);
  });

  it('découpe les cellules en respectant les barres échappées', () => {
    expect(splitRow('| a | `x\\|y` | b |')).toEqual(['a', '`x|y`', 'b']);
  });
});

describe('registre des événements (04 §3.3)', () => {
  it('231 événements, 123 avec au moins un consommateur, 108 de traçabilité', () => {
    expect(EVENT_REGISTRY).toHaveLength(231);
    const consumed = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.length + e.announcedConsumers.length > 0,
    );
    expect(consumed).toHaveLength(123);
    expect(EVENT_REGISTRY.length - consumed.length).toBe(108);
    // « 98 lignes portent des abonnements à ajouter (colonne 4) ».
    expect(EVENT_REGISTRY.filter((e) => e.announcedConsumers.length > 0)).toHaveLength(98);
  });

  it('38 événements core.* émis par M0 (03 §2)', () => {
    expect(EVENT_REGISTRY.filter((e) => e.emitter === 'm0')).toHaveLength(38);
  });

  it('M0 ne consomme que les événements de M0 §8.2 (INT-11)', () => {
    const m0 = EVENT_REGISTRY.filter((e) =>
      [...e.declaredConsumers, ...e.announcedConsumers].includes('m0'),
    ).map((e) => e.name);
    expect(m0.sort()).toEqual([
      'submission.receipt.confirmed',
      'submission.transmission.sent',
      'validation.release.approved',
    ]);
  });
});

describe('synchronisation avec 04', () => {
  it('les fichiers générés correspondent au markdown actuel', async () => {
    expect(await lintRegistrySync(await readRegistryMarkdown())).toEqual([]);
  });

  it('échoue si le markdown change sans régénération', async () => {
    const md = (await readRegistryMarkdown()).replace(
      "| 10 | `CORE_IMPORT_REVIEW` | M0 | Fin de l'ingestion du lot | 30 jours civils (paramètre)",
      "| 10 | `CORE_IMPORT_REVIEW` | M0 | Fin de l'ingestion du lot | 31 jours civils (paramètre)",
    );
    expect((await lintRegistrySync(md)).join('\n')).toContain('rule-codes.ts');
  });
});
