// M6-09 — contrôles PDF dans la validation avant envoi (REQ-M6-017 : B01 à B49).
import type { UUID } from '@biovigil/contracts';
import { synthPdf } from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import { importSynthRt, seedDossier } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function assembleWith(bytes: Uint8Array) {
  const t = createM6TestBed();
  await t.enrollments.seedDefaults(t.system());
  const d = await seedDossier(t, 'p123456', 'non_ectd');
  const docId = await t.documents.add({ bytes, filename: 'doc.pdf', mime: 'application/pdf' });
  const { body } = await t.submissions.request(t.service('m2'), {
    sourceModule: 'm2',
    sourceRef: 'asr:pdf',
    authority: 'HC_MHPD',
    documentVersionIds: [docId],
    dossierId: d.id,
  });
  await importSynthRt(t, body.package.id as UUID, 'p123456');
  const pkg = await t.packages.assemble(t.as('regulatory_affairs'), body.package.id as UUID, {
    format: 'non_ectd',
  });
  return { t, pkg };
}

describe('M6-09 — contrôles PDF', () => {
  it('@REQ-M6-017 PDF protégé : BV-PDF-ENCRYPTED en erreur, paquet validation_failed', async () => {
    const { t, pkg } = await assembleWith(synthPdf({ encrypt: true }));
    expect(pkg.status).toBe('validation_failed');
    const view = await t.validation.get(t.as('regulatory_affairs'), pkg.id);
    const run = view.latestValidationRuns.find((r) => r.rulesetCode === 'PDF')!;
    expect(run.findings.map((f) => `${f.ruleCode}:${f.severity}`)).toEqual([
      'BV-PDF-ENCRYPTED:error',
    ]);
  });

  it('@REQ-M6-017 PDF conforme : version, pages et signets consignés par fichier', async () => {
    const { t, pkg } = await assembleWith(synthPdf({ pages: 12, bookmarks: true, version: '1.6' }));
    expect(pkg.status).toBe('validated');
    const view = await t.validation.get(t.as('regulatory_affairs'), pkg.id);
    expect(view.files.find((f) => f.mime === 'application/pdf')).toMatchObject({
      pdfVersion: '1.6',
      pageCount: 12,
      hasBookmarks: true,
      isSearchable: true,
    });
  });
});
