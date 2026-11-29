// M6-07 — assembleur de paquet : arborescence, XML REP inclus, validation BioVigil enregistrée,
// séquence eCTD attendue, nouvelle version au réassemblage (aucune réécriture).
// REQ-M6-010, REQ-M6-013, REQ-M6-015, REQ-M6-037. Données synthétiques.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { importSynthRt, seedDossier } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function request(t: ReturnType<typeof createM6TestBed>, dossierId: UUID, ref: string) {
  const docId = await t.documents.add({
    bytes: new TextEncoder().encode(`%PDF-1.7 SYNTH ${ref}`),
    filename: 'doc.pdf',
    mime: 'application/pdf',
  });
  const { body } = await t.submissions.request(t.service('m2'), {
    sourceModule: 'm2',
    sourceRef: ref,
    authority: 'HC_MHPD',
    documentVersionIds: [docId],
    dossierId,
  });
  return body.package.id as UUID;
}

describe('M6-07 — assembleur', () => {
  it('@REQ-M6-013 @REQ-M6-015 arborescence avec XML RT ; exécution BIOVIGIL_PRE enregistrée', async () => {
    const t = createM6TestBed();
    await t.enrollments.seedDefaults(t.system());
    const d = await seedDossier(t, 'p123456', 'non_ectd');
    const id = await request(t, d.id, 'asr:assemble-1');
    const ra = t.as('regulatory_affairs');
    const failed = await t.packages.assemble(ra, id, { format: 'non_ectd' });
    // Sans XML RT : BV-REP-01 bloque (REQ-M6-001).
    expect(failed.status).toBe('validation_failed');
    const runs = await t.store.listValidationRuns(failed.id);
    expect(runs.map((r) => r.run.rulesetCode)).toContain('BIOVIGIL_PRE');
    expect(runs.flatMap((r) => r.findings.map((f) => f.ruleCode))).toContain('BV-REP-01');

    // Correction : nouvelle version, l'ancienne est remplacée (aucune réécriture des fichiers).
    await importSynthRt(t, failed.id, 'p123456');
    const versions = await t.store.listPackages(failed.submissionId);
    expect(versions.map((v) => `${v.packageVersion}:${v.status}`)).toEqual([
      '1:superseded',
      '2:draft',
    ]);
    const v2 = await t.packages.assemble(ra, versions[1]!.id, { format: 'non_ectd' });
    expect(v2.status).toBe('validated');
    const files = await t.store.listPackageFiles(v2.id);
    expect(files.map((f) => f.relativePath)).toEqual([
      'p123456/doc-001-v1-0.pdf',
      'p123456/rt-p123456.xml',
    ]);
    expect(await t.store.listPackageFiles(failed.id)).toHaveLength(1);
  });

  it('@REQ-M6-010 eCTD : la séquence doit suivre la dernière reçue (BV-SEQ-01, jeu HC_ECTD)', async () => {
    const t = createM6TestBed();
    await t.enrollments.seedDefaults(t.system());
    const d = await seedDossier(t, 'e123456', 'ectd');
    const id = await request(t, d.id, 'asr:ectd-1');
    await importSynthRt(t, id, 'e123456');
    const pkg = await t.packages.assemble(t.as('regulatory_affairs'), id, {
      format: 'ectd',
      sequence: '0003',
    });
    const codes = (await t.store.listValidationRuns(pkg.id)).flatMap((r) =>
      r.findings.map((f) => f.ruleCode),
    );
    expect(codes).toContain('BV-SEQ-01');
    expect(
      (await t.store.listPackageFiles(pkg.id))[0]!.relativePath.startsWith('e123456/0003/'),
    ).toBe(true);
  });
});
