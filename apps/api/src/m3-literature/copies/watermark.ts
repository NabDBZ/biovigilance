/**
 * Filigrane des textes intégraux (spec §3.5, REQ-M3-013, REQ-M3-023) : « Copie à usage interne de
 * pharmacovigilance — Biomed — {utilisateur} — {date} » sur **chaque page**, côté serveur, à chaque
 * affichage et téléchargement.
 *
 * En production : {@link PdfLibWatermarker} (`pdf-lib`, demande de contrat
 * `2026-11-29-m3-montage-api.md` §5, acceptée) appose le texte en diagonale et en pied de chaque
 * page. Un PDF illisible ou chiffré est refusé (jamais de copie sans filigrane) ;
 * {@link RefusingWatermarker} reste la valeur prudente quand aucun moteur n'est fourni. Les tests
 * unitaires utilisent aussi {@link FakeWatermarker}.
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

/** Texte du filigrane. */
export function watermarkText(user: string, date: string): string {
  return `Copie à usage interne de pharmacovigilance — Biomed — ${user} — ${date}`;
}

/** Apposition du filigrane sur chaque page d'un PDF. */
export interface M3Watermarker {
  stamp(pdf: Uint8Array, text: string): Promise<{ bytes: Uint8Array; pages: number }>;
}

/** Moteur absent : refus d'afficher (jamais de copie sans filigrane). */
export class RefusingWatermarker implements M3Watermarker {
  async stamp(): Promise<never> {
    throw new BiovigilError('INVALID_STATE', 'm3.errors.watermark_unavailable');
  }
}

/**
 * Doublure : compte les pages (`/Type /Page`) et ajoute après chaque page un commentaire PDF
 * portant le filigrane (vérifiable en test).
 */
export class FakeWatermarker implements M3Watermarker {
  async stamp(pdf: Uint8Array, text: string) {
    const src = Buffer.from(pdf).toString('latin1');
    const pages = (src.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length || 1;
    const marks = Array.from({ length: pages }, (_, i) => `%WATERMARK p${i + 1}: ${text}\n`).join(
      '',
    );
    return { bytes: Buffer.concat([Buffer.from(pdf), Buffer.from(marks, 'utf8')]), pages };
  }
}

/** Caractères admis par les polices standard (WinAnsi) en plus de Latin-1. */
const WIN_ANSI_EXTRA = new Set(['—', '–', '’']);

/** Caractères hors WinAnsi remplacés par « ? », jamais retirés en silence. */
function winAnsi(text: string): string {
  return [...text]
    .map((c) => {
      const code = c.codePointAt(0) ?? 0;
      const ok = (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);
      return ok || WIN_ANSI_EXTRA.has(c) ? c : '?';
    })
    .join('');
}

/** Filigrane réel (`pdf-lib`) : diagonale semi-transparente et pied de page, sur chaque page. */
export class PdfLibWatermarker implements M3Watermarker {
  async stamp(pdf: Uint8Array, text: string): Promise<{ bytes: Uint8Array; pages: number }> {
    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(pdf, { updateMetadata: false });
    } catch {
      throw new BiovigilError('VALIDATION', 'm3.errors.watermark_unreadable_pdf');
    }
    const pages = doc.getPages();
    if (pages.length === 0) {
      throw new BiovigilError('VALIDATION', 'm3.errors.watermark_unreadable_pdf');
    }
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const line = winAnsi(text);
    const unit = Math.max(1, font.widthOfTextAtSize(line, 1));
    for (const page of pages) {
      const { width, height } = page.getSize();
      const angle = Math.atan2(height, width);
      const size = Math.max(8, Math.min(28, (Math.hypot(width, height) * 0.8) / unit));
      const w = unit * size;
      page.drawText(line, {
        x: width / 2 - (Math.cos(angle) * w) / 2,
        y: height / 2 - (Math.sin(angle) * w) / 2,
        size,
        font,
        color: rgb(0.75, 0.1, 0.1),
        opacity: 0.25,
        rotate: degrees((angle * 180) / Math.PI),
      });
      const footer = Math.min(9, (width - 24) / unit);
      page.drawText(line, { x: 12, y: 10, size: footer, font, color: rgb(0.4, 0.4, 0.4) });
    }
    doc.setKeywords(['watermarked', 'biomed-internal-pv']);
    return { bytes: await doc.save(), pages: pages.length };
  }
}
