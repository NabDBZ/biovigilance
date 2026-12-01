// Tests d'acceptation M1 — MedDRA, chargement et recherche (lot M1-13).
// Titres identiques à `meddra.feature`. Jeu SYNTHETIC — NOT MedDRA (codes 19999xxx).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  SYNTHETIC_MEDDRA_DIR,
  SYNTH_MEDDRA_CODES as C,
} from '../../../src/m1-icsr/meddra/fixtures/synthetic.js';
import { meddraVersionEntityId } from '../../../src/m1-icsr/meddra/meddra.service.js';
import { createMeddraTestBed } from '../../../src/m1-icsr/test-support/meddra.js';

const SIG = '019acb00-0000-7000-9000-0000000f0002' as UUID;

function ascFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) return [];
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return ascFiles(p);
    return name.toLowerCase().endsWith('.asc') ? [p] : [];
  });
}

describe('Fonctionnalité: MedDRA, chargement et recherche', () => {
  it('@REQ-M1-020 Scénario: Chargement d’une version MedDRA depuis les fichiers ASCII au format MSSO', async () => {
    const t = createMeddraTestBed();
    // Étant donné les archives ZIP anglaise et française de la version fictive "29.1"
    // Quand l'administrateur système charge la version
    const { version, report } = await t.loadSynthetic('29.1');
    // Alors la version "29.1" est enregistrée sans être active
    expect(version).toMatchObject({ version: '29.1', active: false });
    // Et les sommes SHA-256 des 18 fichiers et les comptes de termes par niveau sont tracés
    const ev = t.core.audit.all().find((e) => e.entityId === meddraVersionEntityId('29.1'));
    const meta = ev?.metadata as { files: string[]; counts: Record<string, number> };
    expect(meta.files).toHaveLength(18);
    expect(meta.files.every((f) => /:[0-9a-f]{64}$/.test(f))).toBe(true);
    expect(meta.counts).toEqual(report.counts);
    expect(meta.counts).toMatchObject({ llt: 11, pt: 5, hlt: 4, hlgt: 4, soc: 3 });
  });

  it('@REQ-M1-020 @REQ-M1-021 Scénario: Recherche d’un LLT en français et codage dans la version active', async () => {
    const t = createMeddraTestBed();
    // Étant donné la version fictive "29.1" active
    await t.loadSynthetic('29.1');
    await t.core.transactions.run(t.as('pv_head'), (tctx: TxRequestContext) =>
      t.meddraStore.activate(tctx, '29.1', SIG, '2026-10-01T12:00:00.000Z' as never),
    );
    // Quand le spécialiste PV cherche "cephalee" en français
    const hits = await t.meddra.search(t.as('pv_specialist'), { q: 'cephalee', lang: 'fr' });
    // Alors le LLT est proposé avec son PT et son SOC primaire en français
    expect(hits[0]).toMatchObject({
      version: '29.1',
      lltCode: C.ptHeadache,
      lltName: 'Synth céphalée',
      ptName: 'Synth céphalée',
      primarySocCode: C.socNervous,
      primarySocName: 'Synth affections du système nerveux (SOC)',
    });
    // Et le codage enregistre la version "29.1", le LLT, le PT et le SOC primaire
    expect(await t.meddra.code(C.lltHeadPain)).toMatchObject({
      meddraVersion: '29.1',
      lltCode: C.lltHeadPain,
      ptCode: C.ptHeadache,
      primarySocCode: C.socNervous,
    });
    // Et un LLT non courant est refusé pour un nouveau codage
    await expect(t.meddra.code(C.lltOldDrowsy)).rejects.toMatchObject({
      i18nKey: 'm1.errors.meddra_llt_not_current',
    });
  });

  it('@REQ-M1-043 Scénario: Aucun fichier MedDRA réel dans le dépôt', () => {
    // Étant donné l'absence de licence MedDRA pour le développement
    // Quand on inspecte les fichiers ASCII du dépôt (apps et packages)
    const root = path.resolve(SYNTHETIC_MEDDRA_DIR, '../../../../../../..');
    const files = ['apps', 'packages'].flatMap((d) => ascFiles(path.join(root, d)));
    expect(files.length).toBeGreaterThan(0);
    // Alors seuls les fichiers du jeu "SYNTHETIC — NOT MedDRA" sont présents
    expect(files.filter((f) => !f.startsWith(SYNTHETIC_MEDDRA_DIR))).toEqual([]);
    expect(readFileSync(path.join(SYNTHETIC_MEDDRA_DIR, 'README.md'), 'utf8')).toContain(
      'SYNTHETIC — NOT MedDRA',
    );
    // Et tous leurs codes sont dans la plage fictive 19999xxx
    for (const f of files) {
      for (const code of readFileSync(f, 'utf8').match(/\d{8}/g) ?? []) {
        expect(code).toMatch(/^19999\d{3}$/);
      }
    }
  });
});
