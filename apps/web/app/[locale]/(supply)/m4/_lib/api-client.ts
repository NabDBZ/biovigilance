/**
 * Client typé de l'API de M4 (`/api/v1/m4`), construit sur les schémas Zod de
 * `@biovigil/contracts/m4` : chaque réponse est validée à la réception (écart de contrat :
 * {@link M4ApiError} `CONTRACT`). Modèle : `(core)/documents/_lib/api-client.ts`. Le motif métier
 * d'une erreur (`details.reason`, ex. `M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY`) est conservé.
 *
 * @packageDocumentation
 */
import {
  m4ComplaintCreateBodySchema,
  m4ComplaintSchema,
  m4ConsigneeListSchema,
  m4DashboardSchema,
  m4DestructionSchema,
  m4HhaCreateBodySchema,
  m4HhaSchema,
  m4ImportBatchSchema,
  m4ImportErrorSchema,
  m4LossThresholdSchema,
  m4MonthlyReportSchema,
  m4NoSaleWatchSchema,
  m4ReturnSchema,
  m4RsdIncidentCreateBodySchema,
  m4ShortageSignalSchema,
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
const items = <T extends z.ZodTypeAny>(item: T) => z.object({ items: z.array(item) });

export type M4Consignees = z.infer<typeof m4ConsigneeListSchema>;
export type M4Signal = z.infer<typeof m4ShortageSignalSchema>;
export type M4NoSale = z.infer<typeof m4NoSaleWatchSchema>;
export type M4MonthlyReport = z.infer<typeof m4MonthlyReportSchema>;
export type M4ImportBatch = z.infer<typeof m4ImportBatchSchema>;
export type M4ImportError = z.infer<typeof m4ImportErrorSchema>;
export type M4Threshold = z.infer<typeof m4LossThresholdSchema>;
export type M4Destruction = z.infer<typeof m4DestructionSchema>;
export type M4Return = z.infer<typeof m4ReturnSchema>;
export type M4Hha = z.infer<typeof m4HhaSchema>;
export type M4Complaint = z.infer<typeof m4ComplaintSchema>;

/** Dépôt multipart d'un fichier d'import et de son manifeste (E16). */
async function upload(file: File, manifest: File) {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('manifest', manifest, manifest.name);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/m4/imports`, {
      method: 'POST',
      credentials: 'include',
      headers: { accept: 'application/json', 'x-correlation-id': crypto.randomUUID() },
      body: form,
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
  const parsed = m4ImportBatchSchema.safeParse(await response.json());
  if (!parsed.success) throw new M4ApiError('CONTRACT', response.status);
  return parsed.data;
}

/** Formulaires et écrans complets (lot M4-27). */
export const m4Forms = {
  createComplaint: (body: z.input<typeof m4ComplaintCreateBodySchema>) =>
    request('POST', '/complaints', {
      body: m4ComplaintCreateBodySchema.parse(body),
      schema: m4ComplaintSchema,
    }),
  createHha: (body: z.input<typeof m4HhaCreateBodySchema>) =>
    request('POST', '/hha', { body: m4HhaCreateBodySchema.parse(body), schema: m4HhaSchema }),
  createIncident: (body: z.input<typeof m4RsdIncidentCreateBodySchema>) =>
    request('POST', '/rsd/incidents', {
      body: m4RsdIncidentCreateBodySchema.parse(body),
      schema: m4RsdIncidentSchema,
    }),
  incident: (id: string) => request('GET', `/rsd/incidents/${id}`, { schema: m4RsdIncidentSchema }),
  consignees: (id: string) =>
    request('GET', `/recalls/${id}/consignees`, { schema: m4ConsigneeListSchema }),
  signals: () => request('GET', '/shortage-signals', { schema: items(m4ShortageSignalSchema) }),
  noSale: () => request('GET', '/no-sale-watch', { schema: items(m4NoSaleWatchSchema) }),
  monthly: (id: string) =>
    request('GET', `/rsd/monthly-reports/${id}`, { schema: m4MonthlyReportSchema }),
  destruction: (id: string) =>
    request('GET', `/rsd/destructions/${id}`, { schema: m4DestructionSchema }),
  returnOf: (id: string) => request('GET', `/returns/${id}`, { schema: m4ReturnSchema }),
  imports: () => request('GET', '/imports', { schema: items(m4ImportBatchSchema) }),
  importErrors: (id: string) =>
    request('GET', `/imports/${id}/errors`, { schema: z.array(m4ImportErrorSchema) }),
  acceptImport: (id: string) =>
    request('POST', `/imports/${id}/accept`, { body: {}, schema: m4ImportBatchSchema }),
  upload,
  thresholds: () =>
    request('GET', '/rsd/loss-thresholds', { schema: z.array(m4LossThresholdSchema) }),
  /** URL d'export d'un registre RSD (CSV horodaté, audit `export` côté serveur). */
  registerUrl: (kind: string, from: string, to: string) =>
    `${apiBaseUrl()}/api/v1/m4/rsd/registers/${encodeURIComponent(kind)}?from=${from}&to=${to}&format=csv`,
};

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
