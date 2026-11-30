/**
 * Corpus de PDF d'essai synthétiques (M6-09, réutilisable pour les scripts OQ de M7) :
 * structure minimale avec ou sans protection, JavaScript, pièce jointe, signets, polices ;
 * option de flux compressé. Aucun contenu réel.
 *
 * @packageDocumentation
 */
import { deflateSync } from 'node:zlib';

/** Options du PDF synthétique. */
export interface SynthPdfOptions {
  pages?: number;
  encrypt?: boolean;
  javascript?: boolean;
  attachment?: boolean;
  bookmarks?: boolean;
  font?: boolean;
  /** Place le JavaScript dans un flux `FlateDecode`. */
  compressedJs?: boolean;
  version?: string;
}

/** PDF synthétique minimal. */
export function synthPdf(o: SynthPdfOptions = {}): Uint8Array {
  const pages = o.pages ?? 1;
  const kids = Array.from({ length: pages }, (_, i) => `${10 + i} 0 R`).join(' ');
  const objs: string[] = [];
  objs.push(
    `1 0 obj << /Type /Catalog /Pages 2 0 R${o.bookmarks ? ' /Outlines 3 0 R' : ''}${o.javascript ? ' /Names << /JavaScript 4 0 R >>' : ''}${o.attachment ? ' /Names << /EmbeddedFiles 5 0 R >>' : ''} >> endobj`,
  );
  objs.push(`2 0 obj << /Type /Pages /Kids [${kids}] /Count ${pages} >> endobj`);
  if (o.bookmarks)
    objs.push('3 0 obj << /Type /Outlines /First 6 0 R /Last 6 0 R /Count 1 >> endobj');
  if (o.javascript) objs.push('4 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj');
  if (o.attachment) objs.push('5 0 obj << /Names [(a.txt) 7 0 R] >> endobj');
  for (let i = 0; i < pages; i++) {
    objs.push(
      `${10 + i} 0 obj << /Type /Page /Parent 2 0 R${o.font === false ? '' : ' /Resources << /Font << /F1 8 0 R >> >>'} >> endobj`,
    );
  }
  let body = `%PDF-${o.version ?? '1.7'}\n${objs.join('\n')}\n`;
  if (o.compressedJs) {
    const z = deflateSync(Buffer.from('<< /S /JavaScript /JS (x) >>'));
    body += `20 0 obj << /Length ${z.length} /Filter /FlateDecode >> stream\n${z.toString('latin1')}endstream endobj\n`;
  }
  body += `trailer << /Root 1 0 R${o.encrypt ? ' /Encrypt 9 0 R' : ''} >>\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
