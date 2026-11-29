/**
 * Configuration du moteur PDF/A (variables d'environnement via `@biovigil/config`) :
 *
 * | Variable | Rôle |
 * |---|---|
 * | `PDF_RENDERER` | `gotenberg` (défaut) ou `libreoffice` (développement et tests ; interdit en production et en validation) |
 * | `GOTENBERG_URL` | URL du service interne Gotenberg (obligatoire avec `gotenberg`) |
 * | `SOFFICE_PATH` | exécutable LibreOffice (défaut `soffice`) |
 *
 * @packageDocumentation
 */
import { ConfigError, loadConfig } from '@biovigil/config';
import { z } from 'zod';
import { GotenbergPdfRenderer } from './gotenberg.js';
import { LibreOfficePdfRenderer } from './libreoffice.js';
import type { PdfRenderer } from './renderer.js';

/** Schéma des variables du moteur PDF/A. */
export const pdfRendererEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'validation', 'production']).default('development'),
    PDF_RENDERER: z.enum(['gotenberg', 'libreoffice']).default('gotenberg'),
    GOTENBERG_URL: z.string().url().optional(),
    SOFFICE_PATH: z.string().min(1).default('soffice'),
  })
  .passthrough();

/** Configuration du moteur PDF/A. */
export type PdfRendererEnv = z.infer<typeof pdfRendererEnvSchema>;

/** Charge la configuration ; LibreOffice local est refusé en production et en validation. */
export function loadPdfRendererConfig(
  env: Record<string, string | undefined> = process.env,
): PdfRendererEnv {
  const cfg = loadConfig(pdfRendererEnvSchema, env);
  if (
    cfg.PDF_RENDERER === 'libreoffice' &&
    (cfg.NODE_ENV === 'production' || cfg.NODE_ENV === 'validation')
  ) {
    throw new ConfigError(['PDF_RENDERER (libreoffice interdit en production et en validation)']);
  }
  if (cfg.PDF_RENDERER === 'gotenberg' && !cfg.GOTENBERG_URL) {
    throw new ConfigError(['GOTENBERG_URL']);
  }
  return cfg;
}

/** Construit le moteur à partir de la configuration. */
export function createPdfRenderer(cfg: PdfRendererEnv): PdfRenderer {
  if (cfg.PDF_RENDERER === 'libreoffice') {
    return new LibreOfficePdfRenderer({ binary: cfg.SOFFICE_PATH });
  }
  return new GotenbergPdfRenderer({ baseUrl: cfg.GOTENBERG_URL as string });
}
