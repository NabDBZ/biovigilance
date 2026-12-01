// Tests d'acceptation M0 — traçabilité (lot M0-55). Titres identiques à `tracabilite.feature`.
// Le script est l'outil `@biovigil/tools-traceability` (M7-07), exécuté ici sur le dépôt.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { generate } from '@biovigil/tools-traceability';

describe('Fonctionnalité: Traçabilité des exigences de M0', () => {
  it('@REQ-M0-002 Scénario: Traçabilité des exigences', async () => {
    // Quand le script de traçabilité s'exécute (périmètre M0, sans écrire les sorties)
    const res = await generate({ scope: ['m0'], write: false, strict: true });
    const m0 = res.matrix.requirements.filter((r) => r.module === 'm0' && r.status === 'confirmed');
    expect(m0.length).toBeGreaterThan(50);
    // Alors chaque REQ-M0-NNN confirmé est référencé par au moins un scénario
    const uncovered = m0.filter((r) => r.tests.length === 0).map((r) => r.code);
    // (hors dérogation transitoire inscrite : le cliquet ne peut que diminuer)
    const unexcused = m0.filter((r) => r.tests.length === 0 && !r.derogation).map((r) => r.code);
    expect(unexcused).toEqual([]);
    // Cliquet à zéro : plus aucune dérogation, la barrière de déploiement (mode strict) passe.
    expect(uncovered).toEqual([]);
    expect(res.gate.ok).toBe(true);
  });

  it('Scénario: la CI échoue si un REQ n’est couvert par aucun test', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'biovigil-m055-'));
    try {
      mkdirSync(path.join(root, 'docs/specs/modules'), { recursive: true });
      writeFileSync(path.join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
      writeFileSync(
        path.join(root, 'docs/specs/modules/M0_socle.md'),
        [
          '## 2. Exigences réglementaires',
          '',
          '| REQ | Exigence | Base | Délai | Source | Statut |',
          '|---|---|---|---|---|---|',
          '| REQ-M0-901 | Exigence synthétique non couverte. | interne | — | idem | confirmé |',
          '',
        ].join('\n'),
      );
      const res = await generate({ root, scope: ['m0'], write: false });
      expect(res.gate.ok).toBe(false);
      expect(JSON.stringify(res.gate.failures)).toContain('REQ-M0-901');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
