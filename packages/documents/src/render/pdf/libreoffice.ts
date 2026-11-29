/**
 * Conversion PDF/A-2b par LibreOffice local (`soffice --headless`), moteur de **développement**
 * (aucun conteneur Gotenberg en local). Chaque conversion utilise un profil utilisateur et un
 * répertoire temporaires isolés, supprimés ensuite ; les conversions sont sérialisées (une seule
 * instance de LibreOffice à la fois).
 *
 * Filtre : `pdf:writer_pdf_Export:{"SelectPdfVersion":{"type":"long","value":"2"}}` (PDF/A-2b ;
 * les polices sont incorporées et le chiffrement est interdit par le profil).
 *
 * @packageDocumentation
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PdfRenderError,
  safeFileName,
  type PdfConversionInput,
  type PdfRenderer,
} from './renderer.js';

/** Filtre d'export PDF/A-2b de LibreOffice. */
export const LIBREOFFICE_PDFA2_FILTER =
  'pdf:writer_pdf_Export:{"SelectPdfVersion":{"type":"long","value":"2"}}';

/** Options du moteur local. */
export interface LibreOfficePdfRendererOptions {
  /** Exécutable (défaut `soffice`). */
  binary?: string;
  /** Délai d'une conversion, en ms (défaut 60 s, M0 §11). */
  timeoutMs?: number;
  /** Répertoire temporaire parent (défaut : `os.tmpdir()`). */
  tmpDir?: string;
}

function exec(
  file: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) reject(Object.assign(error, { stdout, stderr }));
        else resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

/** Moteur PDF/A local (LibreOffice). */
export class LibreOfficePdfRenderer implements PdfRenderer {
  readonly name = 'libreoffice';
  private readonly binary: string;
  private readonly timeoutMs: number;
  private readonly tmpDir: string;
  private queue: Promise<unknown> = Promise.resolve();
  private cachedVersion: string | undefined;

  constructor(options: LibreOfficePdfRendererOptions = {}) {
    this.binary = options.binary ?? 'soffice';
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.tmpDir = options.tmpDir ?? os.tmpdir();
  }

  async version(): Promise<string> {
    if (this.cachedVersion) return this.cachedVersion;
    try {
      const { stdout } = await exec(this.binary, ['--version'], 15_000);
      this.cachedVersion = stdout.trim().split(/\s+/).slice(0, 2).join(' ') || 'LibreOffice';
    } catch {
      throw new PdfRenderError('unavailable', 'LibreOffice introuvable', true);
    }
    return this.cachedVersion;
  }

  convertDocxToPdfA(input: PdfConversionInput): Promise<Uint8Array> {
    const run = this.queue.then(() => this.convert(input));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async convert(input: PdfConversionInput): Promise<Uint8Array> {
    const dir = await mkdtemp(path.join(this.tmpDir, 'biovigil-pdfa-'));
    try {
      const source = path.join(dir, safeFileName(input.fileName, 'docx'));
      await writeFile(source, input.docx);
      try {
        await exec(
          this.binary,
          [
            `-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile')).href}`,
            '--headless',
            '--norestore',
            '--nolockcheck',
            '--convert-to',
            LIBREOFFICE_PDFA2_FILTER,
            '--outdir',
            dir,
            source,
          ],
          this.timeoutMs,
        );
      } catch (error) {
        const killed = (error as { killed?: boolean }).killed === true;
        throw new PdfRenderError(
          killed ? 'timeout' : 'engine_failed',
          killed ? 'conversion LibreOffice expirée' : 'conversion LibreOffice échouée',
        );
      }
      const output = source.replace(/\.docx$/, '.pdf');
      let bytes: Buffer;
      try {
        bytes = await readFile(output);
      } catch {
        throw new PdfRenderError('bad_output', 'aucun PDF produit par LibreOffice');
      }
      if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
        throw new PdfRenderError('bad_output', 'sortie LibreOffice non PDF');
      }
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
