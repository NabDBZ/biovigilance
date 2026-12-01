/** M0-54 — outillage d'import initial. Fichiers 100 % synthétiques créés dans un dossier temporaire. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BIOMED_PRODUCTS,
  EXPECTED_SOURCES,
  buildBatchPlan,
  detectProducts,
} from '../biomed-legacy/plan.js';
import { reconcile, renderTransferRecord } from '../biomed-legacy/transfer-record.js';

let root: string;

beforeAll(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'biovigil-legacy-'));
  const w = (rel: string, content: string) => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), content);
  };
  w('revision.md', '# Synthétique\nBio-Méthadone et BIO-OXYCODONE : faits fictifs.');
  w('agent2_etapes.md', 'Feuille de route fictive sans produit.');
  w('timeline.json', '{"paliers":[]}');
  w('roi2/model_d.json', '{"modele":"fictif"}');
  w('trousse_src/Trousse-Nabil-Biomed/README.md', 'Trousse fictive : Bio-Sémaglutide.');
  w('trousse_src/Trousse-Nabil-Biomed/fiches/bio-tapentadol.md', 'Fiche fictive.');
  w('review2/R1_exactitude.md', 'Vérification fictive.');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('M0-54 — import initial Biomed (outillage)', () => {
  it('rattache aux produits (accents et casse ignorés) ; les 10 produits sont déclarés', () => {
    expect(BIOMED_PRODUCTS).toHaveLength(10);
    expect(detectProducts('x bio-semaglutide y BIO-OXYCODONE')).toEqual([
      'Bio-Sémaglutide',
      'Bio-Oxycodone',
    ]);
    expect(detectProducts('aucun produit')).toEqual([]);
  });

  it('plan : classement AR-LEGACY, confidentiel, hachages, rattachement, répertoire de la trousse', () => {
    const plan = buildBatchPlan(root);
    expect(plan.missingSources).toEqual([]);
    expect(plan.items).toHaveLength(7);
    expect(
      plan.items.every(
        (i) => i.classification === 'AR-LEGACY' && i.confidentiality === 'confidential',
      ),
    ).toBe(true);
    expect(plan.items.every((i) => /^[0-9a-f]{64}$/.test(i.sha256))).toBe(true);
    const by = Object.fromEntries(plan.items.map((i) => [i.relativePath, i]));
    expect(by['revision.md']?.products).toEqual(['Bio-Méthadone', 'Bio-Oxycodone']);
    expect(by['agent2_etapes.md']).toMatchObject({ scope: 'all_products', products: [] });
    expect(by['trousse_src/Trousse-Nabil-Biomed/fiches/bio-tapentadol.md']?.products).toEqual([
      'Bio-Tapentadol',
    ]);
    expect(EXPECTED_SOURCES).toHaveLength(6);
    // Une source absente est signalée (le lot ne peut pas être complet).
    const partial = buildBatchPlan(path.join(root, 'review2'));
    expect(partial.missingSources.length).toBe(6);
  });

  it('PV de transfert : lot complet seulement si tout est importé à l’identique ou exclu avec motif', () => {
    const plan = buildBatchPlan(root);
    const imported = plan.items.map((i) => ({
      relativePath: i.relativePath,
      sha256: i.sha256,
      status: 'confirmed' as const,
    }));
    const ok = reconcile(plan, imported);
    expect(ok).toMatchObject({ completed: true, confirmed: 7, excluded: 0 });
    expect(
      renderTransferRecord(plan, ok, { batchNumber: 'BIO-IMP-2027-000001', at: '2027-01-15' }),
    ).toContain('lot complet (completed)');

    const first = imported[0]!;
    const bad = reconcile(plan, [
      { ...first, sha256: '0'.repeat(64) },
      { ...imported[1]!, status: 'excluded' },
      { relativePath: 'intrus.md', sha256: first.sha256, status: 'confirmed' },
    ]);
    expect(bad.completed).toBe(false);
    expect(bad.hashMismatches).toEqual([first.relativePath]);
    expect(bad.excludedWithoutReason).toHaveLength(1);
    expect(bad.unplanned).toEqual(['intrus.md']);
    expect(bad.missing).toHaveLength(5);
    expect(renderTransferRecord(plan, bad, { batchNumber: 'X', at: 'Y' })).toContain('incomplet');
  });
});
