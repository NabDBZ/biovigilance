// M6-09 — contrôles PDF sur un corpus d'essai synthétique (REQ-M6-017 : B01 à B49).
import { describe, expect, it } from 'vitest';
import { PDF_CATALOGUE, inspectPdf, validatePdf } from '../src/validation/pdf/index.js';
import { synthPdf } from '../src/validation/pdf/synthetic.js';

const codes = (bytes: Uint8Array) =>
  validatePdf('p1/a.pdf', inspectPdf(bytes)).map((f) => `${f.ruleCode}:${f.severity}`);

describe('contrôles PDF', () => {
  it('@REQ-M6-017 PDF conforme : version et pages lues, aucun constat', () => {
    const info = inspectPdf(synthPdf({ pages: 3, version: '1.6' }));
    expect(info).toMatchObject({
      isPdf: true,
      version: '1.6',
      pageCount: 3,
      encrypted: false,
      isSearchable: true,
    });
    expect(codes(synthPdf())).toEqual([]);
  });

  it('@REQ-M6-017 protection, JavaScript (même compressé), pièce jointe : erreurs', () => {
    expect(codes(synthPdf({ encrypt: true }))).toEqual(['BV-PDF-ENCRYPTED:error']);
    expect(codes(synthPdf({ javascript: true }))).toEqual(['BV-PDF-JAVASCRIPT:error']);
    expect(codes(synthPdf({ compressedJs: true }))).toEqual(['BV-PDF-JAVASCRIPT:error']);
    expect(codes(synthPdf({ attachment: true }))).toEqual(['BV-PDF-ATTACHMENT:error']);
  });

  it('@REQ-M6-017 signets au-delà de 10 pages ; texte non interrogeable : avertissements', () => {
    expect(codes(synthPdf({ pages: 11 }))).toEqual(['BV-PDF-BOOKMARKS:warning']);
    expect(codes(synthPdf({ pages: 11, bookmarks: true }))).toEqual([]);
    expect(codes(synthPdf({ pages: 10 }))).toEqual([]);
    expect(codes(synthPdf({ font: false }))).toEqual(['BV-PDF-SEARCHABLE:warning']);
  });

  it('fichier qui n’est pas un PDF ; catalogue « à confirmer »', () => {
    expect(codes(Buffer.from('pas un pdf'))).toEqual(['BV-PDF-HEADER:error']);
    expect(codes(Buffer.from('%PDF-1.7 SYNTH sans objets'))).toEqual(['BV-PDF-UNPARSED:info']);
    expect(PDF_CATALOGUE.every((r) => r.status === 'to_confirm')).toBe(true);
    const f = validatePdf('p1/a.pdf', inspectPdf(synthPdf({ encrypt: true })))[0]!;
    expect(f.messageParams).toMatchObject({ hcRef: 'B01-B49' });
  });
});
