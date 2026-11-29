/**
 * Conversion PDF/A-2b par **Gotenberg** (production ; M0 §10.4, §11) : route LibreOffice
 * `POST {baseUrl}/forms/libreoffice/convert`, champ `files`, paramètre `pdfa=PDF/A-2b`.
 * Délai 60 s, 2 essais (M0 §11) ; un 4xx est un échec durable (pas de nouvel essai).
 *
 * Le client HTTP (`fetch`) est injectable : les tests utilisent une doublure HTTP.
 *
 * @packageDocumentation
 */
import {
  PDFA_PROFILE,
  PdfRenderError,
  safeFileName,
  type PdfConversionInput,
  type PdfRenderer,
} from './renderer.js';

/** Options du client Gotenberg. */
export interface GotenbergPdfRendererOptions {
  /** URL du service interne (ex. `http://gotenberg:3000`). */
  baseUrl: string;
  /** Délai d'un essai, en ms (défaut 60 s). */
  timeoutMs?: number;
  /** Nombre d'essais (défaut 2). */
  attempts?: number;
  /** Client HTTP (défaut : `fetch` global). */
  fetch?: typeof fetch;
  /** Version déclarée du service (inventaire), sinon lue sur `GET /version`. */
  version?: string;
}

/** Moteur PDF/A Gotenberg. */
export class GotenbergPdfRenderer implements PdfRenderer {
  readonly name = 'gotenberg';
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly attempts: number;
  private readonly http: typeof fetch;
  private cachedVersion: string | undefined;

  constructor(options: GotenbergPdfRendererOptions) {
    const url = new URL(options.baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('URL Gotenberg invalide');
    }
    this.baseUrl = url.toString().replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.attempts = Math.max(1, options.attempts ?? 2);
    this.http = options.fetch ?? fetch;
    this.cachedVersion = options.version;
  }

  async version(): Promise<string> {
    if (this.cachedVersion) return this.cachedVersion;
    try {
      const res = await this.http(`${this.baseUrl}/version`, {
        signal: AbortSignal.timeout(10_000),
      });
      const text = res.ok ? (await res.text()).trim().slice(0, 40) : '';
      this.cachedVersion = `Gotenberg ${text || 'inconnue'}`;
    } catch {
      this.cachedVersion = 'Gotenberg inconnue';
    }
    return this.cachedVersion;
  }

  async convertDocxToPdfA(input: PdfConversionInput): Promise<Uint8Array> {
    let last: PdfRenderError | undefined;
    for (let attempt = 1; attempt <= this.attempts; attempt++) {
      try {
        return await this.once(input);
      } catch (error) {
        last =
          error instanceof PdfRenderError
            ? error
            : new PdfRenderError('engine_failed', 'appel Gotenberg échoué');
        if (last.permanent) break;
      }
    }
    throw last ?? new PdfRenderError('engine_failed', 'appel Gotenberg échoué');
  }

  private async once(input: PdfConversionInput): Promise<Uint8Array> {
    const form = new FormData();
    form.append(
      'files',
      new Blob([new Uint8Array(input.docx)], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      safeFileName(input.fileName, 'docx'),
    );
    form.append('pdfa', PDFA_PROFILE);
    let res: Response;
    try {
      res = await this.http(`${this.baseUrl}/forms/libreoffice/convert`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timeout = (error as { name?: string }).name === 'TimeoutError';
      throw new PdfRenderError(
        timeout ? 'timeout' : 'unavailable',
        timeout ? 'conversion Gotenberg expirée' : 'Gotenberg injoignable',
      );
    }
    if (!res.ok) {
      // Aucun corps de réponse dans le message (il pourrait reprendre le contenu).
      throw new PdfRenderError(
        'engine_failed',
        `Gotenberg a répondu ${res.status}`,
        res.status >= 400 && res.status < 500,
      );
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') {
      throw new PdfRenderError('bad_output', 'sortie Gotenberg non PDF');
    }
    return bytes;
  }
}
