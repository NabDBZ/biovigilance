/**
 * Rendu PDF du rapport mensuel derrière une interface ({@link ReportRenderer}) :
 * - {@link TextPdfRenderer} : doublure de test et de démonstration (PDF texte minimal, non
 *   certifié PDF/A) ;
 * - {@link SofficePdfRenderer} : moteur de développement LibreOffice (`soffice --convert-to`
 *   PDF/A-2b) ; en production, le rendu PDF/A passe par M0 (Gotenberg).
 *
 * @packageDocumentation
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

/** Moteur de rendu. */
export interface ReportRenderer {
  readonly conformance: string;
  render(title: string, lines: readonly string[]): Promise<Uint8Array>;
}

/** Échappe une chaîne pour un littéral PDF (WinAnsi approximatif : accents conservés en Latin-1). */
function pdfString(s: string): string {
  const latin = [...s].map((c) => (c.charCodeAt(0) < 256 ? c : '?')).join('');
  return `(${latin.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

/** PDF texte minimal (une page par 60 lignes). Doublure : n'est pas un PDF/A certifié. */
export class TextPdfRenderer implements ReportRenderer {
  readonly conformance = 'text-pdf (doublure, non PDF/A)';

  async render(title: string, lines: readonly string[]): Promise<Uint8Array> {
    const all = [title, '', ...lines];
    const pages: string[][] = [];
    for (let i = 0; i < all.length; i += 60) pages.push(all.slice(i, i + 60));
    const objs: string[] = [];
    const add = (o: string) => objs.push(o);
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add('PAGES');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    for (const page of pages) {
      const content = `BT /F1 9 Tf 40 800 Td 12 TL ${page.map((l) => `${pdfString(l)} Tj T*`).join(' ')} ET`;
      const c = add(
        `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
      );
      kids.push(
        add(
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${c} 0 R >>`,
        ),
      );
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.7\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => {
      offsets.push(Buffer.byteLength(out, 'latin1'));
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Uint8Array(Buffer.from(out, 'latin1'));
  }
}

const run = promisify(execFile);

/** Rendu PDF/A-2b par LibreOffice (moteur de développement, `soffice` requis). */
export class SofficePdfRenderer implements ReportRenderer {
  readonly conformance = 'PDF/A-2b (LibreOffice)';

  constructor(private readonly binary = 'soffice') {}

  async render(title: string, lines: readonly string[]): Promise<Uint8Array> {
    const dir = await mkdtemp(path.join(tmpdir(), 'm5-report-'));
    try {
      const html = `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><h1>${esc(title)}</h1>${lines
        .map((l) => `<p>${esc(l)}</p>`)
        .join('')}`;
      const src = path.join(dir, 'report.html');
      await writeFile(src, html, 'utf8');
      await run(
        this.binary,
        [
          '--headless',
          '--convert-to',
          'pdf:writer_web_pdf_Export:{"SelectPdfVersion":{"type":"long","value":"2"}}',
          '--outdir',
          dir,
          src,
        ],
        { timeout: 120_000 },
      );
      return new Uint8Array(await readFile(path.join(dir, 'report.pdf')));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
