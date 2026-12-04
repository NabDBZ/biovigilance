/**
 * PDF fictif minimal (Helvetica, texte ASCII, une ligne par opérateur `Tj`), sans dépendance :
 * sert la monographie synthétique de la démonstration de la visionneuse (IA-01 §6, lot L6).
 * Le texte des pages, tel que pdf.js le reconstruit (`page-text-v1`), est figé dans
 * `app/[locale]/(safety)/m2/_components/ai-sources/demo-fixture.ts`.
 */

function escapePdfText(text: string): string {
  return text.replace(/[\\()]/g, (c) => `\\${c}`);
}

/** Construit un PDF (Letter, 612 × 792 pt) dont chaque page contient les lignes données. */
export function buildSyntheticPdf(pages: readonly (readonly string[])[]): Uint8Array {
  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1 : catalogue, 2 : arbre des pages, 3 : police ; puis (page, contenu) par page.
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  pages.forEach((lines, i) => {
    const pageId = 4 + i * 2;
    const contentId = pageId + 1;
    pageIds.push(pageId);
    const body = [
      'BT',
      '/F1 11 Tf',
      '72 720 Td',
      ...lines.flatMap((line, n) => [
        ...(n > 0 ? ['0 -18 Td'] : []),
        `(${escapePdfText(line)}) Tj`,
      ]),
      'ET',
    ].join('\n');
    objects[pageId] =
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
