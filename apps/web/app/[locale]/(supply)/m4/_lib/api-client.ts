/**
 * Client typé de l'API de M4 (`/api/v1/m4`), construit sur les schémas Zod de
 * `@biovigil/contracts/m4` : chaque réponse est validée à la réception (écart de contrat :
 * {@link M4ApiError} `CONTRACT`). Modèle : `(core)/documents/_lib/api-client.ts`. Le motif métier
 * d'une erreur (`details.reason`, ex. `M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY`) est conservé.
 *
 * @packageDocumentation
 */
import {
  m4DashboardSchema,
  m4RecallSchema,
  m4RsdIncidentSchema,
  m4WorkItemListSchema,
} from '@biovigil/contracts/m4';
import { z } from 'zod';

export type M4WorkItem = z.infer<typeof m4WorkItemListSchema>['items'][number];
export type M4Recall = z.infer<typeof m4RecallSchema>;
export type M4RsdIncident = z.infer<typeof m4RsdIncidentSchema>;
export type M4Dashboard = z.infer<typeof m4DashboardSchema>;

/** Erreur d'API (code normalisé et motif métier, sans PII). */
export class M4ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly reason?: string,
  ) {
    super(reason ?? code);
    this.name = 'M4ApiError';
  }
}

/** URL de base de l'API (sans barre oblique finale). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST',
  path: string,
  options: { body?: unknown; schema: S },
): Promise<z.output<S>> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/m4${path}`, {
      method,
      credentials: 'include',
      headers: {
        accept: 'application/json',
        'x-correlation-id': crypto.randomUUID(),
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new M4ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { error?: { code?: string; details?: { reason?: string } } }
      | undefined;
    throw new M4ApiError(
      body?.error?.code ?? 'UNKNOWN',
      response.status,
      body?.error?.details?.reason,
    );
  }
  const parsed = options.schema.safeParse(await response.json());
  if (!parsed.success) throw new M4ApiError('CONTRACT', response.status);
  return parsed.data;
}

const challengeSchema = z.object({ challengeId: z.string() }).passthrough();

/** Appels de M4. */
export const m4Api = {
  workItems: () => request('GET', '/work-items', { schema: m4WorkItemListSchema }),
  dashboard: () => request('GET', '/dashboard', { schema: m4DashboardSchema }),
  recall: (id: string) => request('GET', `/recalls/${id}`, { schema: m4RecallSchema }),
  incidents: () =>
    request('GET', '/rsd/incidents', { schema: z.object({ items: z.array(m4RsdIncidentSchema) }) }),
  /** Défi de signature du lancement (la preuve OIDC suit la réauthentification de M0). */
  launchChallenge: (id: string) =>
    request('POST', `/recalls/${id}/launch/challenge`, { body: {}, schema: challengeSchema }),
  launch: (id: string, esign: { challengeId: string; idToken: string }) =>
    request('POST', `/recalls/${id}/launch`, { body: { esign }, schema: m4RecallSchema }),
};
