// M6-08 — moteur de règles non-eCTD v5.3 dans l'API : exécution `HC_NONECTD` enregistrée,
// paquet `validation_failed`, avertissement accepté avec raison (REQ-M6-014, REQ-M6-017).
// Scénario §13 « Rejet avant envoi d'un PDF trop volumineux et d'un nom trop long ».
import type { UUID } from '@biovigil/contracts';
import { MB } from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import { nonEctdRuleset } from '../../src/m6-submissions/packages/hc-rules.js';
import { importSynthRt, seedDossier } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function setup(mime = 'application/pdf') {
  const t = createM6TestBed();
  await t.enrollments.seedDefaults(t.system());
  const d = await seedDossier(t, 'p123456', 'non_ectd');
  const docId = await t.documents.add({
    bytes: new TextEncoder().encode('%PDF-1.7 SYNTH'),
    filename: 'doc',
    mime,
  });
  const { body } = await t.submissions.request(t.service('m2'), {
    sourceModule: 'm2',
    sourceRef: `asr:${mime}`,
    authority: 'HC_MHPD',
    documentVersionIds: [docId],
    dossierId: d.id,
  });
  await importSynthRt(t, body.package.id as UUID, 'p123456');
  return { t, d, packageId: body.package.id as UUID };
}

describe('M6-08 — non-eCTD v5.3', () => {
  it('@REQ-M6-017 PDF de 210 Mo et nom de 70 caractères : NONECTD-A03b et NONECTD-C05 en erreur', async () => {
    const { t, d, packageId } = await setup();
    const pkg = (await t.store.getPackage(packageId))!;
    const fake = (path: string, length: number) => ({
      path,
      bytes: { length } as Uint8Array,
      sourceId: path,
      fileName: path.split('/').at(-1)!,
      mime: 'application/pdf',
      sha256: '0'.repeat(64),
      md5: '0'.repeat(32),
    });
    const res = await nonEctdRuleset(t.platform, t.rep).run({
      ctx: t.as('regulatory_affairs'),
      pkg,
      submission: (await t.store.getSubmission(pkg.submissionId))!,
      dossier: d,
      topLevelFolder: 'p123456',
      format: 'non_ectd',
      entries: [fake('p123456/rapport.pdf', 210 * MB), fake(`p123456/${'n'.repeat(66)}.pdf`, 10)],
    });
    const errors = res.findings.filter((f) => f.severity === 'error').map((f) => f.ruleCode);
    expect(errors).toEqual(expect.arrayContaining(['NONECTD-A03b', 'NONECTD-C05']));
    expect(res.rulesetVersion).toBe('5.3');
  });

  it('@REQ-M6-017 paquet en erreur : validation_failed, exécution HC_NONECTD enregistrée', async () => {
    // Pièce sans extension connue : NONECTD-A08 (extension) en erreur.
    const { t, packageId } = await setup('application/octet-stream');
    const pkg = await t.packages.assemble(t.as('regulatory_affairs'), packageId, {
      format: 'non_ectd',
    });
    expect(pkg.status).toBe('validation_failed');
    const view = await t.validation.get(t.as('read_only_auditor'), pkg.id);
    const hc = view.latestValidationRuns.find((r) => r.rulesetCode === 'HC_NONECTD')!;
    expect(hc).toMatchObject({ rulesetVersion: '5.3', result: 'fail' });
    expect(hc.findings.map((f) => f.ruleCode)).toContain('NONECTD-A08');
  });

  it('@REQ-M6-017 avertissement accepté avec raison ; une erreur ne peut pas l’être ; relance', async () => {
    const { t, packageId } = await setup();
    const ra = t.as('regulatory_affairs');
    const pkg = await t.packages.assemble(ra, packageId, { format: 'non_ectd' });
    expect(pkg.status).toBe('validated');
    let pending = await t.validation.pending(pkg.id);
    expect(pending.errors).toHaveLength(0);
    const warning = pending.unacceptedWarnings.find((f) => f.ruleCode === 'REP-XSD')!;
    const accepted = await t.validation.accept(ra, pkg.id, warning.id, {
      reason: 'Feuilles de style REP non encore reçues (démarche 1)',
    });
    expect(accepted.acceptedReason).toMatch(/démarche 1/);
    pending = await t.validation.pending(pkg.id);
    expect(pending.unacceptedWarnings).toHaveLength(0);
    await expect(
      t.validation.accept(t.as('pv_specialist'), pkg.id, warning.id, { reason: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const rerun = await t.validation.validate(ra, pkg.id);
    expect(rerun.runs.map((r) => r.rulesetCode)).toEqual(['BIOVIGIL_PRE', 'HC_NONECTD', 'PDF']);
    expect((await t.validation.runs(ra, pkg.id)).length).toBe(7);
  });
});
