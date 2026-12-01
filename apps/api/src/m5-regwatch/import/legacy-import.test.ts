// M5-29b, M5-29c, M5-29d : import de la documentation antérieure sur des fichiers **synthétiques**
// (les fichiers de Biomed sont absents du dépôt : emplacements prévus, `file_missing`).
// Essai à blanc, application, idempotence, verdicts, questions, DIN « 00000000 » refusé.
// REQ-M5-027.
import { describe, expect, it } from 'vitest';
import { createM5Services } from '../services.js';
import { createM5TestBed } from '../test-support/setup.js';
import { readR1, readRevision } from './facts/facts-reader.js';
import {
  FsLegacyFileSource,
  LEGACY_ROOT,
  M5_LEGACY_FILES,
  MemoryLegacyFileSource,
  legacyFile,
} from './legacy-files.js';
import { readTrousseReadme } from './portfolio/portfolio-reader.js';

const REVISION = `# Révision SYNTH
## A — Faits
| Code | Domaine | Valeur retenue | Verdict | Source |
|---|---|---|---|---|
| A-1 | frais | Frais SYNTH de 10 $ | CONFIRMÉ | https://exemple.test/a1 |
| A-2 | normes | Norme SYNTH de 5 j | NON VÉRIFIABLE | — |
| A-3 | licence | Valeur SYNTH | À CONFIRMER | https://exemple.test/a3 |
## E-1 — Synthèse
| Domaine | Énoncé | Base légale | Source |
|---|---|---|---|
| frais | Énoncé SYNTH | Règlement SYNTH | https://exemple.test/e1 |
## Annexe
- Source SYNTH : https://exemple.test/u1
- https://exemple.test/u2
`;

const R1 = `# R1 SYNTH
## B — Codes BDPP
| Code | Produit | Statut | Date | Verdict |
|---|---|---|---|---|
| 900001 | SYNTH-GEN | Marketed | 2021-03-18 | CONFIRMÉ |
| 900002 | SYNTH-B | Approved | 2022-01-01 | À CORRIGER |
## C — Corrections
| Code | Correction |
|---|---|
| C-1 | Correction SYNTH |
## D — Questions
- D-1 : Question synthétique 1 ?
- D-9 : Question synthétique 9 ?
`;

const README = `# Trousse SYNTH
## Produits
| Produit | Teneurs | Forme | Concédants | Molécule |
|---|---|---|---|---|
| SYNTH Alpha | 10 mg; 20 mg | comprimé | SYNTH Lic A | synthalpha |
| SYNTH Beta | 00000000 | capsule | SYNTH Lic B; SYNTH Lic C | synthbeta |
## Concurrents
- SYNTH Concurrent
`;

const NOTES = `## Benchmarks
| Produit | Type | Jours | Année | Étape |
|---|---|---|---|---|
| SYNTH Doxy | ands | 126 | 2025 | first_question |
| SYNTH X | inconnu | 10 | 2025 | decision |
`;

function bed(files: Record<string, string> = {}) {
  const t = createM5TestBed('2027-01-15T15:00:00Z');
  const s = createM5Services({
    platform: t.platform,
    store: t.store,
    options: { biomedOrganizationId: t.core.ctx.actor.id },
    legacyFiles: new MemoryLegacyFileSource(files),
  });
  return { t, s, ra: t.as('regulatory_affairs') };
}

describe('M5-29 import de la documentation antérieure', () => {
  it('emplacements prévus ; aucun fichier dans le dépôt : file_missing (aucune donnée inventée)', async () => {
    expect(M5_LEGACY_FILES.map((f) => f.path)).toContain('revision.md');
    expect(legacyFile('trousse/01-presentation.pdf')?.lot).toBe('M5-29d');
    expect(legacyFile('../etc/passwd')).toBeUndefined();
    const fs = new FsLegacyFileSource(`../../${LEGACY_ROOT}`);
    expect(await fs.read('revision.md')).toBeUndefined();
    expect(await fs.read('../x')).toBeUndefined();
    const { s, ra } = bed();
    const r = await s.legacyImport.run(ra, {
      files: ['revision.md', 'inconnu.md'],
      mappingVersion: '1.0',
    });
    expect(r.anomalies).toEqual([
      { file: 'revision.md', code: 'file_missing' },
      { file: 'inconnu.md', code: 'unknown_file' },
    ]);
  });

  it('lecteurs : verdicts mappés, codes BDPP, questions', () => {
    const rev = readRevision(REVISION);
    expect(rev.facts.map((f) => f.verification)).toEqual([
      'confirmed',
      'unverifiable',
      'to_confirm',
      'confirmed',
    ]);
    expect(rev.searches).toHaveLength(2);
    const r1 = readR1(R1);
    expect(r1.searches[0]?.items.map((i) => i.verdict)).toEqual(['confirmed', 'to_correct']);
    expect(r1.questions.map((q) => q.code)).toEqual(['R1-D-1', 'R1-D-9']);
    const p = readTrousseReadme(README, { 'SYNTH Alpha': ['SYNTH Lic corrigé'] });
    expect(p.products[0]?.licensors).toEqual(['SYNTH Lic corrigé']);
    expect(p.anomalies).toContainEqual({ section: 'SYNTH Beta', code: 'placeholder_din_rejected' });
    expect(p.products[1]?.strengths).toEqual([]);
  });

  it('@REQ-M5-027 essai à blanc puis application ; 2e import : 0 création', async () => {
    const files = {
      'revision.md': REVISION,
      'review2/R1_exactitude.md': R1,
      'trousse/README.md': README,
      'trousse/NOTES-logique.md': NOTES,
      'trousse/01-synth.pdf': '%PDF-1.7 SYNTH',
    };
    const { t, s, ra } = bed(files);
    await t.baselineImport.importScenarioD(ra);
    const paths = Object.keys(files);
    const dry = await s.legacyImport.run(ra, { files: paths, mappingVersion: '1.0' });
    expect(dry.dryRun).toBe(true);
    expect(dry.importId).toBeNull();
    const c = Object.fromEntries(dry.counts.map((x) => [x.entity, x.count]));
    expect(c).toMatchObject({
      referenceFacts: 5,
      searchRecords: 3,
      searchResultItems: 2,
      authorityQuestions: 2,
    });
    expect(await t.store.referenceFacts.list()).toHaveLength(0);
    const done = await s.legacyImport.run(ra, {
      files: paths,
      mappingVersion: '1.0',
      dryRun: false,
    });
    expect(done.importId).toBeTruthy();
    expect(await t.store.referenceFacts.list()).toHaveLength(5);
    const qs = await t.store.authorityQuestions.list();
    expect(qs.find((q) => q.code === 'R1-D-9')?.blockingMilestoneIds).toHaveLength(1);
    const details = await t.store.searchDetails.list({ legacy: true });
    expect(details.every((d) => d.performedBy === 'legacy_import')).toBe(true);
    expect((await t.store.externalProducts.get('900001'))?.status).toBe('Marketed');
    expect((await t.store.watchlist.list({ role: 'our_molecule' })).map((w) => w.value)).toEqual([
      'synthalpha',
      'synthbeta',
    ]);
    expect(await t.store.benchmarks.list()).toHaveLength(1);
    expect(done.anomalies).toContainEqual({
      file: 'trousse/NOTES-logique.md',
      section: 'SYNTH X',
      code: 'unknown_subtype',
    });
    expect(done.anomalies).toContainEqual({
      file: 'trousse/README.md',
      section: 'SYNTH Alpha',
      code: 'product_missing',
    });
    expect(done.anomalies).toContainEqual({
      file: 'trousse/01-synth.pdf',
      code: 'import_batch_unavailable',
    });
    const again = await s.legacyImport.run(ra, {
      files: paths,
      mappingVersion: '1.0',
      dryRun: false,
    });
    expect(again.counts).toEqual([{ entity: 'skipped', count: 5 }]);
    expect(await t.store.referenceFacts.list()).toHaveLength(5);
    await expect(
      s.legacyImport.run(t.as('executive_reader'), { files: paths, mappingVersion: '1.0' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('fiche concédant créée pour un produit déjà au référentiel de M0', async () => {
    const { t, s, ra } = bed({ 'trousse/README.md': README });
    await t.product({ name: 'Alpha', strengths: ['10 mg'] });
    const done = await s.legacyImport.run(ra, {
      files: ['trousse/README.md'],
      mappingVersion: '1.0',
      dryRun: false,
    });
    expect(done.counts).toContainEqual({ entity: 'licensorDeals', count: 1 });
    expect((await t.store.deals.list())[0]?.candidateName).toBe('SYNTH Lic A');
  });
});
