import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { PdfLibWatermarker, watermarkText } from './watermark.js';

async function samplePdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([595, 842]);
  return doc.save();
}

describe('PdfLibWatermarker (REQ-M3-013, REQ-M3-023)', () => {
  it('appose le filigrane sur chaque page', async () => {
    const text = watermarkText('Utilisatrice Synthétique 名', '2027-03-02');
    const src = await samplePdf(3);
    const out = await new PdfLibWatermarker().stamp(src, text);
    expect(out.pages).toBe(3);
    expect(out.bytes.length).toBeGreaterThan(src.length);
    const reread = await PDFDocument.load(out.bytes);
    expect(reread.getPageCount()).toBe(3);
    expect(reread.getKeywords()).toContain('watermarked');
    for (const page of reread.getPages()) expect(page.node.Contents()).toBeDefined();
  });

  it('refuse un fichier illisible (jamais de copie sans filigrane)', async () => {
    await expect(
      new PdfLibWatermarker().stamp(new TextEncoder().encode('pas un pdf'), 'x'),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
