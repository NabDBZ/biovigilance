// Lots M0-36 à M0-39 : briques pures de l'import (ZIP sûr, courriels, OCR/langue, PII, suggestions).
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  EicarOnlyScanner,
  FixedOcrEngine,
  SimpleTextExtractor,
  detectLanguage,
  isSafeArchivePath,
  parseEml,
  piiHeuristics,
  safeUnzip,
  sha256Hex,
  suggestLinks,
  type OcrEngine,
  type TextExtractor,
  type VirusScanner,
} from '../../src/import/index.js';

const zipOf = async (
  files: Record<string, Uint8Array | string>,
  opts: Omit<JSZip.JSZipGeneratorOptions<'uint8array'>, 'type'> = {},
): Promise<Uint8Array> => {
  const z = new JSZip();
  for (const [k, v] of Object.entries(files)) z.file(k, v);
  return z.generateAsync({ ...opts, type: 'uint8array', compression: 'DEFLATE' });
};

describe('ingestion', () => {
  it('REQ-M0-036 : ZIP sûr — traversée de chemin et bombe refusées, entrées valides extraites', async () => {
    expect(isSafeArchivePath('a/b.pdf')).toBe(true);
    expect(isSafeArchivePath('../evil.txt')).toBe(false);
    expect(isSafeArchivePath('/etc/passwd')).toBe(false);
    expect(isSafeArchivePath('C:/x')).toBe(false);
    const ok = await safeUnzip(await zipOf({ 'dossier/a.txt': 'Bonjour', 'b.txt': 'Salut' }));
    expect(ok.map((e) => e.path).sort()).toEqual(['b.txt', 'dossier/a.txt']);
    // JSZip normalise « ../ » : on fabrique le nom brut dans l'archive.
    const evil = await zipOf({ 'xx/evil.txt': 'x' });
    const raw = Buffer.from(evil);
    const patched = Buffer.from(
      raw.toString('latin1').replaceAll('xx/evil.txt', '../evil.txt'),
      'latin1',
    );
    await expect(safeUnzip(new Uint8Array(patched))).rejects.toMatchObject({
      i18nKey: 'errors.import.zip_path',
    });
    const bomb = await zipOf({ 'zeros.bin': new Uint8Array(5_000_000) });
    await expect(
      safeUnzip(bomb, { maxEntries: 10, maxTotalBytes: 1_000_000, maxRatio: 100 }),
    ).rejects.toMatchObject({
      i18nKey: 'errors.import.zip_bomb',
    });
    const many = await zipOf(
      Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`f${i}.txt`, 'x'])),
    );
    await expect(
      safeUnzip(many, { maxEntries: 5, maxTotalBytes: 1e9, maxRatio: 1e6 }),
    ).rejects.toMatchObject({
      i18nKey: 'errors.import.zip_too_many_entries',
    });
  });

  it('antivirus (doublure EICAR), SHA-256, extraction texte et PDF synthétique', async () => {
    const eicar = new TextEncoder().encode(
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
    );
    expect(await (new EicarOnlyScanner() as VirusScanner).scan(eicar, 'x')).toEqual({
      clean: false,
      signature: 'EICAR-Test-File',
    });
    expect(sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const pdf = new TextEncoder().encode(
      '%PDF-1.4\nBT (Rapport de pharmacovigilance) Tj ET\n%%EOF',
    );
    expect(
      await (new SimpleTextExtractor() as TextExtractor).extract(pdf, 'application/pdf', 'a.pdf'),
    ).toEqual({
      text: 'Rapport de pharmacovigilance',
      hasTextLayer: true,
    });
  });
});

describe('OCR et langue', () => {
  it('REQ-M0-038 : OCR d’un PDF numérisé (doublure), langue détectée', async () => {
    const ocr: OcrEngine = new FixedOcrEngine({
      '%PDF-scan': { text: 'Procédure de rappel des lots et des produits', confidence: 0.91 },
    });
    const r = await ocr.recognize(new TextEncoder().encode('%PDF-scan…'), 'application/pdf', [
      'fra',
      'eng',
    ]);
    expect(r.confidence).toBeCloseTo(0.91);
    expect(
      detectLanguage('La procédure de rappel est décrite dans le document et les annexes.'),
    ).toBe('fr');
    expect(
      detectLanguage(
        'The recall procedure is described in the document and the annexes for the team.',
      ),
    ).toBe('en');
    expect(detectLanguage('abc')).toBe('other');
  });
});

describe('courriels', () => {
  it('EML : en-têtes, corps, 2 pièces jointes', () => {
    const eml = [
      'From: "Expéditeur fictif" <expediteur@exemple.test>',
      'Subject: =?utf-8?B?UmFwcG9ydCBzeW50aMOpdGlxdWU=?=',
      'Date: Tue, 10 Jan 2017 10:00:00 -0500',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="XYZ"',
      '',
      '--XYZ',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Bonjour, voici les pièces.',
      '--XYZ',
      'Content-Type: application/pdf; name="a.pdf"',
      'Content-Disposition: attachment; filename="a.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from('%PDF-1.4 A').toString('base64'),
      '--XYZ',
      'Content-Type: text/plain; name="b.txt"',
      'Content-Disposition: attachment; filename="b.txt"',
      '',
      'Pièce B',
      '--XYZ--',
      '',
    ].join('\r\n');
    const mail = parseEml(new TextEncoder().encode(eml));
    expect(mail.subject).toBe('Rapport synthétique');
    expect(mail.text).toContain('Bonjour');
    expect(mail.attachments.map((a) => a.filename)).toEqual(['a.pdf', 'b.txt']);
    expect(Buffer.from(mail.attachments[0]!.bytes).toString()).toBe('%PDF-1.4 A');
  });
});

describe('courriels : encodages', () => {
  it('quoted-printable, mot encodé Q, HTML seul débalisé, pièce jointe sans nom, en-têtes absents', () => {
    const eml = [
      'Subject: =?utf-8?Q?Proc=C3=A9dure_fictive?=',
      'Content-Type: multipart/alternative; boundary=ALT',
      '',
      '--ALT',
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      '<p>Texte HTML =C3=A9crit sur une ligne co=',
      'up=C3=A9e</p>',
      '--ALT',
      'Content-Type: application/octet-stream',
      'Content-Disposition: attachment',
      '',
      'données',
      '--ALT--',
      '',
    ].join('\r\n');
    const mail = parseEml(new TextEncoder().encode(eml));
    expect(mail.subject).toBe('Procédure fictive');
    expect(mail.from).toBe('');
    expect(mail.date).toBeUndefined();
    expect(mail.text).toBe('Texte HTML écrit sur une ligne coupée');
    expect(mail.attachments).toEqual([
      expect.objectContaining({ filename: 'piece-jointe', mime: 'application/octet-stream' }),
    ]);
  });

  it('message simple sans en-tête de type : corps en texte brut', () => {
    const mail = parseEml(new TextEncoder().encode('From: a@exemple.test\n\nCorps fictif.'));
    expect(mail).toMatchObject({ from: 'a@exemple.test', text: 'Corps fictif.', attachments: [] });
  });
});

describe('revue', () => {
  it('REQ-M0-060 : PII suspectées (date de naissance, mention patient) ; suggestions DIN et produit', () => {
    expect(piiHeuristics('Patient synthétique né le 1980-01-01').reasons).toEqual([
      'birth_date',
      'patient_mention',
    ]);
    expect(piiHeuristics('Procédure générale').suspected).toBe(false);
    const s = suggestLinks('DIN 99000001 de SYNTHÉTAMINE, méthylphénidate', {
      presentations: [{ id: 'p1', din: '99000001', productId: 'x' }],
      products: [{ id: 'x', brandName: 'SYNTHÉTAMINE (synthétique)' }],
      substances: [{ id: 's', innFr: 'méthylphénidate', innEn: 'methylphenidate' }],
      organizations: [],
    });
    expect(s.map((x) => [x.kind, x.refId])).toEqual([
      ['din', 'p1'],
      ['product', 'x'],
      ['substance', 's'],
    ]);
  });
});
