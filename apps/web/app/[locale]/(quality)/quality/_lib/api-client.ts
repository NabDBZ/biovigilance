/**
 * Client typé de l'API de M7 (`/api/v1/m7`) pour les écrans de qualité : chaque réponse est
 * validée par les schémas de `@biovigil/contracts/m7` (un écart de contrat lève
 * {@link M7ApiError} `CONTRACT`). Modèle : `(core)/documents/_lib/api-client.ts`.
 *
 * @packageDocumentation
 */
import { pageSchema } from '@biovigil/contracts';
import { m7DossierSchema, m7GvpDashboardSchema } from '@biovigil/contracts/m7';
import type { M7_DOSSIER_KINDS } from '@biovigil/contracts/m7';
import type { z } from 'zod';

export type M7Dossier = z.infer<typeof m7DossierSchema>;
export type M7DossierKind = (typeof M7_DOSSIER_KINDS)[number];
export type M7GvpDashboard = z.infer<typeof m7GvpDashboardSchema>;

/** Erreur d'API (code normalisé, sans PII). */
export class M7ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = 'M7ApiError';
  }
}

function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

async function get<S extends z.ZodTypeAny>(
  path: string,
  query: Record<string, string | undefined>,
  schema: S,
): Promise<z.output<S>> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined) params.set(k, v);
  const qs = params.toString();
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/m7${path}${qs ? `?${qs}` : ''}`, {
      credentials: 'include',
      headers: { accept: 'application/json' },
    });
  } catch {
    throw new M7ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const code =
      response.status === 403 ? 'FORBIDDEN' : response.status === 404 ? 'NOT_FOUND' : 'UNKNOWN';
    throw new M7ApiError(code, response.status);
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new M7ApiError('CONTRACT', response.status);
  return parsed.data;
}

/** API de M7. */
export const m7Api = {
  dossiers: (kind?: M7DossierKind) => get('/dossiers', { kind }, pageSchema(m7DossierSchema)),
  gvp: (from: string, to: string) => get('/dashboards/gvp', { from, to }, m7GvpDashboardSchema),
};
