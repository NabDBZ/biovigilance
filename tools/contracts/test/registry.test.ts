import { describe, expect, it } from 'vitest';
import {
  EVENT_REGISTRY,
  RETIRED_EVENTS,
  RULE_CODE_REGISTRY,
  checkRegistryIntegrity,
  findRegisteredRule,
} from '../../../packages/contracts/src/registry/index.js';
import { readRegistryMarkdown } from '../src/generate.js';
import { computeRegistrySummaries, lintRegistrySummaries, lintRegistrySync } from '../src/lint.js';
import {
  expandCodes,
  parseEventRegistry,
  parseRuleRegistry,
  splitRow,
} from '../src/parse-registry.js';

const MODULES = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const;

describe('registre des règles (04 §2)', () => {
  it('reproduit la synthèse du §2 : lignes, en vigueur et datées par module', () => {
    // « Par module (lignes / en vigueur / datées) : M0 10 / 6 / 6 ; M1 18 / 18 / 16 ;
    //   M2 29 / 29 / 28 ; M3 11 / 11 / 10 ; M4 41 / 40 / 40 ; M5 22 / 22 / 22 ; M6 11 / 11 / 11 ;
    //   M7 22 / 21 / 18 ».
    const expected = {
      m0: [10, 6, 6],
      m1: [18, 18, 16],
      m2: [29, 29, 28],
      m3: [11, 11, 10],
      m4: [41, 40, 40],
      m5: [22, 22, 22],
      m6: [11, 11, 11],
      m7: [22, 21, 18],
    };
    for (const m of MODULES) {
      const rows = new Map<number, string>();
      for (const r of RULE_CODE_REGISTRY.filter((x) => x.module === m)) rows.set(r.row, r.status);
      const inForce = [...rows.values()].filter((s) => s !== 'retired').length;
      const dated = [...rows.values()].filter((s) => s === 'active').length;
      expect([rows.size, inForce, dated], m).toEqual(expected[m]);
    }
  });

  it('164 lignes : 6 retirées, 4 classes de conservation, 2 barrières, 1 action, 151 datées', () => {
    const byRow = new Map<number, string>();
    for (const r of RULE_CODE_REGISTRY) byRow.set(r.row, r.status);
    const count = (s: string) => [...byRow.values()].filter((x) => x === s).length;
    expect(byRow.size).toBe(164);
    expect(count('retired')).toBe(6);
    expect(count('retention_class')).toBe(4);
    expect(count('barrier')).toBe(2);
    expect(count('action')).toBe(1);
    expect(count('active')).toBe(151);
  });

  it('corrections M0-59b : formes M6 et M1, action M1_HC_DOWNGRADE_STOP', () => {
    const shape = (c: string) => findRegisteredRule(c)?.shape;
    expect(shape('M6_DOSSIER_ID_WINDOW')).toBe('offset_before');
    expect(shape('M6_CERT_EXPIRY')).toBe('offset_before');
    expect(shape('M1_PARTNER_RECONCILIATION')).toBe('months');
    expect(findRegisteredRule('M1_HC_DOWNGRADE_STOP')).toMatchObject({
      status: 'action',
      shape: null,
      computation: 'action (pas de calcul)',
    });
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
  it('230 événements en vigueur, 121 avec au moins un consommateur, 109 de traçabilité', () => {
    expect(EVENT_REGISTRY).toHaveLength(230);
    const consumed = EVENT_REGISTRY.filter(
      (e) => e.declaredConsumers.length + e.announcedConsumers.length > 0,
    );
    expect(consumed).toHaveLength(121);
    expect(EVENT_REGISTRY.length - consumed.length).toBe(109);
    // « 95 lignes portent des abonnements à ajouter (colonne 4) ».
    expect(EVENT_REGISTRY.filter((e) => e.announcedConsumers.length > 0)).toHaveLength(95);
  });

  it('icsr.config.flag_changed est barré (INT-15) ; une ligne barrée sans consommateur', () => {
    expect(RETIRED_EVENTS.map((e) => e.name)).toEqual(['icsr.config.flag_changed']);
    expect(EVENT_REGISTRY.find((e) => e.name === 'icsr.config.flag_changed')).toBeUndefined();
    const md =
      '## 3. E\n\n### 3.1 Préfixes\n\n| Préfixe | Module | S |\n|---|---|---|\n| `icsr` | M1 | x |\n\n### 3.3 Événements\n\n| Événement | Émetteur | C | A | P |\n|---|---|---|---|---|\n| ~~`icsr.a.b`~~ | M1 | M2 | — | x |\n\n## 4. F\n';
    expect(() => parseEventRegistry(md)).toThrow(/retiré icsr\.a\.b avec des consommateurs/);
  });

  it('M6 retiré de la colonne 4 des 10 événements de la demande m6-abonnements', () => {
    for (const name of [
      'homologation.authorization.created',
      'homologation.authorization.issued',
      'homologation.authorization.updated',
      'regwatch.regchange.detected',
      'regwatch.regchange.closed',
      'supply.discontinuation.decided',
      'supply.discontinuation.minister_notified',
      'supply.discontinuation.posted',
      'supply.recall.decided',
      'supply.rsd_monthly_report.submitted',
    ]) {
      expect(EVENT_REGISTRY.find((e) => e.name === name)?.announcedConsumers, name).not.toContain(
        'm6',
      );
    }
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

describe('lignes « Synthèse » (contrôle 4)', () => {
  it('les synthèses du §2 et du §3.3 sont exactes', async () => {
    const md = await readRegistryMarkdown();
    expect(lintRegistrySummaries(md)).toEqual([]);
    const { rules, events } = computeRegistrySummaries(md);
    expect(rules).toMatchObject({ rows: 164, codes: 167, inForce: 158, dated: 151, actions: 1 });
    expect(events).toEqual({
      events: 230,
      retired: 1,
      consumed: 121,
      traceability: 109,
      announcedRows: 95,
    });
  });

  it('détecte une synthèse inexacte ou illisible', async () => {
    const md = await readRegistryMarkdown();
    const wrong = md
      .replace('soit **151 règles datées**', 'soit **152 règles datées**')
      .replace('M7 22 / 21 / 18', 'M7 22 / 21 / 19')
      .replace('109 sont de traçabilité', '108 sont de traçabilité');
    const errors = lintRegistrySummaries(wrong).join('\n');
    expect(errors).toContain(
      '[SUMMARY_MISMATCH] 04 §2 : règles datées = 152 écrit, 151 au tableau',
    );
    expect(errors).toContain('[SUMMARY_MISMATCH] 04 §2 : M7 22 / 21 / 19 écrit, 22 / 21 / 18');
    expect(errors).toContain('[SUMMARY_MISMATCH] 04 §3.3 : traçabilité = 108 écrit, 109');
    const unreadable = md
      .replace('1 action (pas de calcul)', 'une action')
      .replace('M0 10 / 6 / 6', 'M0 dix');
    const errs = lintRegistrySummaries(unreadable).join('\n');
    expect(errs).toContain('[SUMMARY_UNREADABLE] 04 §2 : « actions »');
    expect(errs).toContain('[SUMMARY_UNREADABLE] 04 §2 : décompte de M0');
    const missing = md.replace(/^Synthèse/gm, 'Résumé');
    expect(lintRegistrySummaries(missing)).toEqual([
      '[SUMMARY_UNREADABLE] 04 §2 : ligne « Synthèse » absente',
      '[SUMMARY_UNREADABLE] 04 §3.3 : ligne « Synthèse » absente',
    ]);
  });
});
