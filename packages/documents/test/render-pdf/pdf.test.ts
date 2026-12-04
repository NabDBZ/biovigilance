/**
 * PDF/A-2b (lot M0-27) : conversion réelle par LibreOffice local (moteur de développement),
 * client Gotenberg contre une doublure HTTP, contrôle de conformité, page de signatures.
 * Données synthétiques ; veraPDF n'est pas installé (validation complète en IQ).
 */
import { execFile, execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SignatureView, UUID } from '@biovigil/contracts';
import { renderDocx } from '../../src/render/docx/index.js';
import {
  GotenbergPdfRenderer,
  LibreOfficePdfRenderer,
  PdfRenderError,
  checkPdfAConformance,
  createPdfRenderer,
  formatEasternDateTime,
  loadPdfRendererConfig,
  signaturePageNodes,
  withSignaturePage,
  xmpValue,
} from '../../src/render/pdf/index.js';

const run = promisify(execFile);

function has(bin: string): boolean {
  try {
    execFileSync(bin, ['--version'], { stdio: 'ignore', timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}
const hasSoffice = has('soffice');
const hasPdftotext = (() => {
  try {
    execFileSync('pdftotext', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
if (!hasSoffice && process.env.CI) throw new Error('LibreOffice (soffice) est requis en CI.');

const HASH = 'a'.repeat(63) + 'b';
const signature = (over: Partial<SignatureView>): SignatureView => ({
  id: '019acb00-0000-7000-8000-00000000c001' as UUID,
  signerUserId: '019acb00-0000-7000-8000-00000000a001' as UUID,
  signerPrintedName: 'Réviseuse fictive',
  signerTitle: 'Assurance qualité',
  meaning: 'reviewed',
  statement: { fr: 'J’ai revu ce document.', en: 'I have reviewed this document.' },
  signedAt: '2026-12-01T15:15:30.000Z',
  signedHash: HASH,
  ...over,
});
/**
 * Mention synthétique de la rédaction assistée (IA-01 §7) : raison de la signature réservée à
 * l'enregistrement (`reasonRecordOnly`, QO-IA-07), jamais rendue.
 */
const AI_REASON = 'Rédaction assistée par IA : oui, modèle fictif-1, consignes v1';
/** Raison synthétique ordinaire (imprimée sous le signataire). */
const OTHER_REASON = 'Approbation après correction de forme (raison synthétique)';
const signatures = [
  signature({ reason: AI_REASON, reasonRecordOnly: true }),
  signature({
    id: '019acb00-0000-7000-8000-00000000c002' as UUID,
    signerPrintedName: 'Approbatrice fictive',
    signerTitle: 'Responsable de la pharmacovigilance',
    meaning: 'approved',
    statement: { fr: 'J’approuve ce contenu.', en: 'I approve this content.' },
    signedAt: '2026-07-01T13:00:00.000Z',
    reason: OTHER_REASON,
  }),
  signature({
    id: '019acb00-0000-7000-8000-00000000c003' as UUID,
    signerPrintedName: 'Signature invalidée fictive',
    invalidatedAt: '2026-12-01T16:00:00.000Z',
  }),
];
const content = {
  type: 'doc' as const,
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Objet' }] },
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Procédure synthétique de gestion des cas (é, à, ç).' }],
    },
  ],
};

async function pdfText(pdf: Uint8Array): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'biovigil-pdftext-'));
  try {
    const file = path.join(dir, 'a.pdf');
    await writeFile(file, pdf);
    const { stdout } = await run('pdftotext', ['-layout', file, '-']);
    return stdout;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('REQ-M0-031 : page de signatures (manifestation)', () => {
  it('date et heure en heure de l’Est avec le décalage UTC (heure normale et heure avancée)', () => {
    expect(formatEasternDateTime('2026-12-01T15:15:30Z', 'fr')).toBe(
      '2026-12-01 10:15:30 HE (UTC−05:00)',
    );
    expect(formatEasternDateTime('2026-07-01T13:00:00Z', 'en')).toBe(
      '2026-07-01 09:00:00 ET (UTC−04:00)',
    );
  });

  it('signataire, titre, signification (énoncé FR/EN), date HE, identifiant, hachage ; sans les signatures invalidées', () => {
    const nodes = signaturePageNodes({
      number: 'BIO-SOP-PV-001',
      version: '1.0',
      title: 'SOP fictive',
      hashSha256: HASH,
      signatures,
      locale: 'fr',
    });
    const json = JSON.stringify(nodes);
    expect(nodes[0]).toEqual({ type: 'pageBreak' });
    for (const s of ['Réviseuse fictive', 'Assurance qualité', 'Revu', 'J’ai revu ce document.']) {
      expect(json).toContain(s);
    }
    expect(json).toContain('Approuvé');
    expect(json).toContain('2026-12-01 10:15:30 HE (UTC−05:00)');
    expect(json).toContain('019acb00-0000-7000-8000-00000000c001');
    expect(json).toContain(HASH);
    expect(json).not.toContain('Signature invalidée fictive');
    expect(json).not.toContain(AI_REASON);
    const table = nodes.find((n) => n.type === 'table');
    // En-tête, réviseuse (raison réservée à l'enregistrement : pas de ligne), approbatrice et la
    // ligne de raison sous l'approbatrice.
    expect(table?.content).toHaveLength(4);
    expect(table?.content?.[3]).toEqual({
      type: 'tableRow',
      content: [
        {
          type: 'tableCell',
          attrs: { colspan: 4 },
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Raison de la signature : ', marks: [{ type: 'bold' }] },
                { type: 'text', text: OTHER_REASON },
              ],
            },
          ],
        },
      ],
    });
    const en = JSON.stringify(
      signaturePageNodes({
        number: 'N',
        version: '1.0',
        title: 'T',
        hashSha256: HASH,
        signatures,
        locale: 'en',
      }),
    );
    expect(en).toContain('Signature page');
    expect(en).toContain('I have reviewed this document.');
    expect(en).toContain('Reason for signing: ');
    expect(en).toContain(OTHER_REASON);
    expect(en).not.toContain('Raison de la signature');
  });

  it('REQ-IA-012 (QO-IA-07) : une raison réservée à l’enregistrement n’est jamais rendue (FR/EN)', () => {
    for (const locale of ['fr', 'en'] as const) {
      const nodes = signaturePageNodes({
        number: 'N',
        version: '1.0',
        title: 'T',
        hashSha256: HASH,
        signatures: [signature({ reason: AI_REASON, reasonRecordOnly: true })],
        locale,
      });
      const json = JSON.stringify(nodes);
      // En-tête et signataire seulement : ni ligne de raison, ni libellé, ni texte de la mention.
      expect(nodes.find((n) => n.type === 'table')?.content).toHaveLength(2);
      expect(json).not.toContain(AI_REASON);
      expect(json).not.toMatch(/Raison de la signature|Reason for signing/);
      expect(json).toContain('Réviseuse fictive');
    }
  });

  it('IA-01 §7 : sans raison, aucune ligne de raison', () => {
    const nodes = signaturePageNodes({
      number: 'N',
      version: '1.0',
      title: 'T',
      hashSha256: HASH,
      signatures: [signature({}), signature({ reason: '   ' })],
      locale: 'fr',
    });
    expect(nodes.find((n) => n.type === 'table')?.content).toHaveLength(3);
    expect(JSON.stringify(nodes)).not.toContain('Raison de la signature');
  });
});

describe('contrôle de conformité PDF/A-2b (sans veraPDF)', () => {
  it('un PDF ordinaire échoue : XMP absent, polices non incorporées, intention de sortie absente', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    page.drawText('Texte synthétique', { font: await doc.embedFont(StandardFonts.Helvetica) });
    const report = await checkPdfAConformance(await doc.save());
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual(
      expect.arrayContaining([
        'xmp_missing',
        'pdfaid_part',
        'pdfaid_conformance',
        'output_intent_missing',
        'font_not_embedded',
      ]),
    );
    expect(report.fonts).toEqual([{ name: 'Helvetica', subtype: 'Type1', embedded: false }]);
    expect(report.veraPdf).toBe('not_run');
  });

  it('un PDF chiffré échoue (QO-29 : aucune sécurité)', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const plain = Buffer.from(await doc.save({ useObjectStreams: false })).toString('latin1');
    const encrypted = plain.replace(/trailer\s*<</, (m) => `${m}\n/Encrypt 1 0 R`);
    const report = await checkPdfAConformance(new Uint8Array(Buffer.from(encrypted, 'latin1')));
    expect(report.ok).toBe(false);
    expect(report.checks.notEncrypted).toBe(false);
  });

  it('lit pdfaid en élément comme en attribut XMP', () => {
    expect(xmpValue('<pdfaid:part>2</pdfaid:part>', 'pdfaid:part')).toBe('2');
    expect(xmpValue('<rdf:Description pdfaid:conformance="B"/>', 'pdfaid:conformance')).toBe('B');
    expect(xmpValue('<x/>', 'pdfaid:part')).toBeNull();
  });
});

describe.skipIf(!hasSoffice)(
  'REQ-M0-047 REQ-M0-031 : conversion réelle par LibreOffice local',
  () => {
    const renderer = new LibreOfficePdfRenderer();

    it('DOCX (M0-26) + page de signatures → PDF/A-2b conforme (XMP part 2 / B, sans chiffrement, polices incorporées)', async () => {
      const docx = await renderDocx({
        content: withSignaturePage(content, {
          number: 'BIO-SOP-PV-001',
          version: '1.0',
          title: 'SOP fictive',
          hashSha256: HASH,
          signatures,
          locale: 'fr',
        }),
        meta: {
          number: 'BIO-SOP-PV-001',
          version: '1.0',
          status: 'signed',
          title: 'SOP fictive',
          language: 'fr',
        },
      });
      const pdf = await renderer.convertDocxToPdfA({ docx: docx.bytes, fileName: docx.fileName });
      const report = await checkPdfAConformance(pdf);
      expect(report.problems).toEqual([]);
      expect(report).toMatchObject({
        ok: true,
        profile: 'PDF/A-2b',
        checks: {
          xmpPresent: true,
          pdfaPart: '2',
          pdfaConformance: 'B',
          notEncrypted: true,
          outputIntent: true,
          fontsEmbedded: true,
        },
      });
      expect(report.fonts.length).toBeGreaterThan(0);
      expect(report.pageCount).toBe(2);
      expect(await renderer.version()).toMatch(/^LibreOffice \d/);
      if (hasPdftotext) {
        const text = await pdfText(pdf);
        expect(text).toContain('Page de signatures');
        expect(text).toContain('Réviseuse fictive');
        expect(text).toContain('Approuvé');
        const flat = text.replace(/\s+/g, ' ');
        expect(flat).toContain('2026-12-01 10:15:30');
        expect(flat).toContain('HE (UTC−05:00)');
        expect(flat).toContain('Assurance qualité');
        expect(text.replace(/\s+/g, '')).toContain(HASH);
        expect(text).not.toContain('Signature invalidée fictive');
        expect(flat).toContain(`Raison de la signature : ${OTHER_REASON}`);
        // QO-IA-07 : la mention IA (raison réservée à l'enregistrement) n'est pas rendue.
        expect(flat).not.toContain('Rédaction assistée');
        expect(flat).not.toContain('fictif-1');
        expect(flat.match(/Raison de la signature/g)).toHaveLength(1);
        // Version signée : aucun filigrane « brouillon ».
        expect(text).not.toContain('BROUILLON');
      }
    }, 120_000);

    it('un moteur absent donne une PdfRenderError (aucun contenu dans le message)', async () => {
      const missing = new LibreOfficePdfRenderer({ binary: 'soffice-absent-synthetique' });
      await expect(
        missing.convertDocxToPdfA({ docx: new Uint8Array([1, 2, 3]), fileName: 'x.docx' }),
      ).rejects.toBeInstanceOf(PdfRenderError);
      await expect(missing.version()).rejects.toMatchObject({ code: 'unavailable' });
    });
  },
);

describe('client Gotenberg (doublure HTTP)', () => {
  let server: Server;
  let base = '';
  const calls: { url: string; body: string; contentType: string }[] = [];
  let script: ((n: number) => { status: number; body: Buffer; delayMs?: number }) | undefined;

  const read = (req: IncomingMessage) =>
    new Promise<Buffer>((resolve) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
    });

  beforeAll(async () => {
    server = createServer((req, res) => {
      void read(req).then((body) => {
        calls.push({
          url: req.url ?? '',
          body: body.toString('latin1'),
          contentType: String(req.headers['content-type']),
        });
        if (req.url === '/version') {
          res.writeHead(200).end('8.11.0');
          return;
        }
        const r = script?.(calls.length) ?? { status: 500, body: Buffer.alloc(0) };
        setTimeout(() => res.writeHead(r.status).end(r.body), r.delayMs ?? 0);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const pdfBytes = Buffer.from('%PDF-1.7\n%synthetique\n');

  it('route LibreOffice, champ `files`, `pdfa=PDF/A-2b` ; 2 essais sur une erreur 5xx', async () => {
    calls.length = 0;
    script = (n) =>
      n === 1 ? { status: 503, body: Buffer.alloc(0) } : { status: 200, body: pdfBytes };
    const renderer = new GotenbergPdfRenderer({ baseUrl: `${base}/` });
    const out = await renderer.convertDocxToPdfA({
      docx: new Uint8Array(Buffer.from('PK-docx-synthetique')),
      fileName: 'BIO-SOP-PV-001_v1.0_fr.docx',
    });
    expect(Buffer.from(out).toString('latin1')).toBe(pdfBytes.toString('latin1'));
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toBe('/forms/libreoffice/convert');
    expect(calls[1]?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(calls[1]?.body).toMatch(/name="files"; filename="BIO-SOP-PV-001_v1.0_fr.docx"/);
    expect(calls[1]?.body).toMatch(/name="pdfa"\r\n\r\nPDF\/A-2b/);
    expect(calls[1]?.body).toContain('PK-docx-synthetique');
    expect(await renderer.version()).toBe('Gotenberg 8.11.0');
  });

  it('un 4xx est un échec durable (un seul essai) ; une sortie non PDF est refusée ; délai dépassé', async () => {
    calls.length = 0;
    script = () => ({ status: 400, body: Buffer.from('contenu fictif') });
    const renderer = new GotenbergPdfRenderer({ baseUrl: base, attempts: 3 });
    const err = await renderer
      .convertDocxToPdfA({ docx: new Uint8Array([1]), fileName: 'a.docx' })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PdfRenderError);
    expect((err as PdfRenderError).message).not.toContain('contenu fictif');
    expect(calls).toHaveLength(1);

    script = () => ({ status: 200, body: Buffer.from('pas un pdf') });
    await expect(
      renderer.convertDocxToPdfA({ docx: new Uint8Array([1]), fileName: 'a.docx' }),
    ).rejects.toMatchObject({ code: 'bad_output' });

    script = () => ({ status: 200, body: pdfBytes, delayMs: 500 });
    const slow = new GotenbergPdfRenderer({ baseUrl: base, timeoutMs: 50, attempts: 1 });
    await expect(
      slow.convertDocxToPdfA({ docx: new Uint8Array([1]), fileName: 'a.docx' }),
    ).rejects.toMatchObject({ code: 'timeout' });
  });

  it('configuration : LibreOffice interdit en production, URL Gotenberg exigée', () => {
    expect(() =>
      loadPdfRendererConfig({ NODE_ENV: 'production', PDF_RENDERER: 'libreoffice' }),
    ).toThrow();
    expect(() => loadPdfRendererConfig({ NODE_ENV: 'production' })).toThrow();
    const cfg = loadPdfRendererConfig({ NODE_ENV: 'production', GOTENBERG_URL: base });
    expect(createPdfRenderer(cfg).name).toBe('gotenberg');
    expect(
      createPdfRenderer(loadPdfRendererConfig({ NODE_ENV: 'test', PDF_RENDERER: 'libreoffice' }))
        .name,
    ).toBe('libreoffice');
  });
});
