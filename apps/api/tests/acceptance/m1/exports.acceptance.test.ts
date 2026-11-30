// Exports CIOMS I et listes linéaires (lot M1-30) : `exports.feature`. Rendu réel : DOCX de M0
// documents, PDF/A par LibreOffice (si disponible) et contrôle de conformité pdf-lib ; veraPDF n'est
// pas exécuté (validation complète en IQ). Données 100 % synthétiques.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';
import { renderDocx } from '@biovigil/documents/render/docx';
import { LibreOfficePdfRenderer, checkPdfAConformance } from '@biovigil/documents/render/pdf';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { ExportService, type ExportRenderer } from '../../../src/m1-icsr/exports/export.service.js';
import { lineListingCsv } from '../../../src/m1-icsr/exports/documents.js';
import { caseWithSections } from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const hasSoffice = (() => {
  try {
    execFileSync('soffice', ['--version'], { stdio: 'ignore', timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
})();

function bed() {
  const t = createM1TestBed();
  const files = new Map<UUID, Uint8Array>();
  let n = 0;
  const put = (bytes: Uint8Array) => {
    const fileId =
      `019acb00-0000-7000-9000-${(0xe7000 + n++).toString(16).padStart(12, '0')}` as UUID;
    files.set(fileId, bytes);
    return { fileId, sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const renderer: ExportRenderer = {
    async renderDocument(_ctx, i) {
      const docx = await renderDocx({
        content: i.tiptapJson,
        meta: {
          number: 'BIO-ICSR-2027-000001',
          version: '1.0',
          status: 'draft',
          title: i.title,
          language: i.language,
        },
        language: i.language,
      });
      if (i.format === 'docx') return put(docx.bytes);
      const pdf = await new LibreOfficePdfRenderer({ timeoutMs: 120_000 }).convertDocxToPdfA({
        docx: docx.bytes,
        fileName: 'cioms.docx',
      });
      return { ...put(pdf), conformance: 'PDF/A-2b' };
    },
    async putFile(_ctx, i) {
      return put(i.bytes);
    },
  };
  return { t, files, svc: new ExportService(t.platform, t.repo, t.cases, renderer) };
}

const text = async (bytes: Uint8Array) =>
  (await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string')).replace(
    /<[^>]+>/g,
    ' ',
  );

describe('Exports (M1-30)', () => {
  it('@REQ-M1-022 Scénario: CIOMS I en DOCX FR et EN, PII masquée, export audité', async () => {
    const { t, svc, files } = bed();
    const st = await caseWithSections(t);
    const ctx = t.as('pv_specialist');
    const fr = await svc.cioms(ctx, st.case.id, { lang: 'fr', format: 'docx' });
    const en = await svc.cioms(ctx, st.case.id, { lang: 'en', format: 'docx' });
    expect(fr.fileSha256).not.toBe(en.fileSha256);
    const frText = await text(files.get(fr.fileId as UUID)!);
    const enText = await text(files.get(en.fileId as UUID)!);
    expect(frText).toContain('Déclaration d’effet indésirable (CIOMS I)');
    expect(enText).toContain('Adverse reaction report (CIOMS I)');
    expect(frText).toContain(st.case.safetyReportId);
    expect(frText).toMatch(/\[x\]/); // hospitalisation cochée
    // Aucune PII : ni le déclarant ni le patient en clair.
    expect(frText).not.toContain('SYNTHCANARY');
    expect(frText).not.toContain('1972');
    const audits = t.core.audit.all().filter((a) => a.action === 'export');
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits[0]?.metadata)).toContain(fr.fileSha256);
    await expect(
      svc.cioms(t.as('employee'), st.case.id, { lang: 'fr', format: 'docx' }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it.skipIf(!hasSoffice)(
    '@REQ-M1-022 Scénario: CIOMS I en PDF/A conforme (LibreOffice + pdf-lib)',
    async () => {
      const { t, svc, files } = bed();
      const st = await caseWithSections(t);
      for (const lang of ['fr', 'en'] as const) {
        const r = await svc.cioms(t.as('pv_specialist'), st.case.id, { lang, format: 'pdfa' });
        const bytes = files.get(r.fileId as UUID)!;
        expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
        const report = await checkPdfAConformance(bytes);
        expect(report.problems).toEqual([]);
        expect(report.ok).toBe(true);
        expect(report.veraPdf).toBe('not_run');
      }
    },
    300_000,
  );

  it('@REQ-M1-029 @REQ-M1-030 Scénario: liste linéaire filtrée, sans PII, CSV sûr', async () => {
    const { t, svc, files } = bed();
    const a = await caseWithSections(t, undefined, { receivedAt: '2027-03-04T14:00:00Z' });
    t.clock.set('2027-04-10T15:00:00Z');
    const b = await caseWithSections(t, undefined, { receivedAt: '2027-04-10T14:00:00Z' });
    await t.core.transactions.run(t.as('pv_head'), async (tctx) => {
      await t.repo.updateCase(tctx, { ...(await t.cases.requireCase(a.case.id)), isSerious: true });
    });
    const rows = await svc.lineListingRows({
      from: '2027-03-01',
      to: '2027-03-31',
      format: 'csv',
      lang: 'fr',
    });
    expect(rows.map((r) => r.caseNumber)).toEqual([a.case.caseNumber]);
    expect(rows[0]).toMatchObject({ serious: true, ptCodes: [19998006] });
    const both = await svc.lineListingRows({
      from: '2027-03-01',
      to: '2027-04-30',
      format: 'csv',
      lang: 'fr',
      serious: 'true',
    });
    expect(both).toHaveLength(1);
    expect(b.case.caseNumber).not.toBe(a.case.caseNumber);
    const csv = await svc.lineListing(t.as('pv_specialist'), {
      from: '2027-03-01',
      to: '2027-04-30',
      format: 'csv',
      lang: 'en',
    });
    const body = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
      files.get(csv.fileId as UUID)!,
    );
    expect(body.startsWith('﻿Case,Day 0')).toBe(true);
    expect(body).toContain(a.case.caseNumber);
    expect(body).not.toContain('SYNTHCANARY');
    await expect(
      svc.lineListing(t.as('pv_specialist'), { from: '2027-05-01', to: '2027-04-01' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(
      lineListingCsv(
        [
          {
            caseNumber: '=HYPERLINK("x")',
            day0: '2027-01-01',
            status: 's',
            serious: false,
            expected: true,
            country: 'CA',
            ptCodes: [],
          },
        ],
        'en',
      ),
    ).toContain("'=HYPERLINK");
  });

  it('@REQ-M1-022 Scénario: sans moteur de rendu, l’export est refusé', async () => {
    const t = createM1TestBed();
    const svc = new ExportService(t.platform, t.repo, t.cases, {
      renderDocument: async () => {
        throw new Error('indisponible');
      },
      putFile: async () => {
        throw new Error('indisponible');
      },
    });
    const st = await caseWithSections(t);
    await expect(svc.cioms(t.as('pv_specialist'), st.case.id, { format: 'docx' })).rejects.toThrow(
      'indisponible',
    );
  });
});
