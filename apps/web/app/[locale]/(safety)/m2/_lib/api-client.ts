/**
 * Client typé de l'API de M2 (`/api/v1/m2`), construit sur les schémas Zod de
 * `@biovigil/contracts/m2` : chaque réponse est validée à la réception (écart de contrat :
 * {@link M2ApiError} `CONTRACT`). Modèle : `(core)/documents/_lib/api-client.ts`.
 *
 * @packageDocumentation
 */
import { pageSchema } from '@biovigil/contracts';
import {
  m2DashboardSchema,
  m2ForeignAuthoritySchema,
  m2InspectionPackageSchema,
  m2JobAcceptedSchema,
  m2KpiResponseSchema,
  m2ReportDetailSchema,
} from '@biovigil/contracts/m2';
import {
  aiCitationOpenedViewSchema,
  aiDraftRunViewSchema,
  aiDraftSourcePreviewSchema,
  aiReviewViewSchema,
  type AiCitationOpenedBody,
  type AiDraftRegenerateBody,
  type AiDraftRequestBody,
  type AiReviewStatusBody,
} from '@biovigil/contracts/ai';
import type { z } from 'zod';

export type M2Dashboard = z.infer<typeof m2DashboardSchema>;
export type M2Dossier = M2Dashboard['dossiers'][number];
export type M2Kpis = z.infer<typeof m2KpiResponseSchema>;
export type M2ReportDetail = z.infer<typeof m2ReportDetailSchema>;
export type M2InspectionPackage = z.infer<typeof m2InspectionPackageSchema>;
export type M2ForeignAuthority = z.infer<typeof m2ForeignAuthoritySchema>;

/** Erreur d'API (code normalisé, sans PII). */
export class M2ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = 'M2ApiError';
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
    response = await fetch(`${apiBaseUrl()}/api/v1/m2${path}`, {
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
    throw new M2ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { error?: { code?: string } }
      | undefined;
    throw new M2ApiError(body?.error?.code ?? 'UNKNOWN', response.status);
  }
  const parsed = options.schema.safeParse(await response.json());
  if (!parsed.success) throw new M2ApiError('CONTRACT', response.status);
  return parsed.data;
}

/** Appels de M2. */
export const m2Api = {
  dashboard: () => request('GET', '/dashboard', { schema: m2DashboardSchema }),
  kpis: (from: string, to: string) =>
    request('GET', `/kpis?from=${from}&to=${to}`, { schema: m2KpiResponseSchema }),
  report: (id: string) =>
    request('GET', `/reports/${encodeURIComponent(id)}`, { schema: m2ReportDetailSchema }),
  authorities: () =>
    request('GET', '/foreign-authorities?limit=100', {
      schema: pageSchema(m2ForeignAuthoritySchema),
    }),
  generateInspection: (input: { from: string; to: string }) =>
    request('POST', '/inspection-packages', { body: input, schema: m2JobAcceptedSchema }),
  inspection: (id: string) =>
    request('GET', `/inspection-packages/${encodeURIComponent(id)}`, {
      schema: m2InspectionPackageSchema,
    }),
};

const report = (id: string) => `/reports/${encodeURIComponent(id)}`;

/** Appels de la rédaction assistée et de sa relecture (IA-01 lots L4 et L7). */
export const m2AiApi = {
  review: (reportId: string) =>
    request('GET', `${report(reportId)}/ai-review`, { schema: aiReviewViewSchema }),
  sources: (reportId: string) =>
    request('GET', `${report(reportId)}/ai-draft-sources`, { schema: aiDraftSourcePreviewSchema }),
  requestDraft: (reportId: string, body: AiDraftRequestBody) =>
    request('POST', `${report(reportId)}/ai-drafts`, { body, schema: aiDraftRunViewSchema }),
  run: (reportId: string, runId: string) =>
    request('GET', `${report(reportId)}/ai-drafts/${encodeURIComponent(runId)}`, {
      schema: aiDraftRunViewSchema,
    }),
  regenerate: (reportId: string, sectionId: string, body: AiDraftRegenerateBody) =>
    request(
      'POST',
      `${report(reportId)}/ai-drafts/sections/${encodeURIComponent(sectionId)}/regenerate`,
      { body, schema: aiDraftRunViewSchema },
    ),
  setStatus: (reportId: string, sectionId: string, body: AiReviewStatusBody) =>
    request(
      'POST',
      `${report(reportId)}/ai-review/sections/${encodeURIComponent(sectionId)}/status`,
      { body, schema: aiReviewViewSchema },
    ),
  citationOpened: (reportId: string, body: AiCitationOpenedBody) =>
    request('POST', `${report(reportId)}/ai-review/citations/opened`, {
      body,
      schema: aiCitationOpenedViewSchema,
    }),
  bibliography: (reportId: string) =>
    request('POST', `${report(reportId)}/ai-review/bibliography`, {
      body: {},
      schema: aiReviewViewSchema,
    }),
};
