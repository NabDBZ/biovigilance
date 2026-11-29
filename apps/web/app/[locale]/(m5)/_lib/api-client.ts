/**
 * Client typé de l'API de M5 (`/api/v1/m5`), construit sur les schémas Zod de
 * `@biovigil/contracts/m5` : chaque réponse est validée à la réception (un écart de contrat lève
 * {@link M5ApiError} `CONTRACT`). Modèle : `(core)/documents/_lib/api-client.ts`.
 *
 * Routes provisoires (demande de contrat `2026-11-29-m5-api-d6`) : liste des rapports, défi de
 * signature, PDF.
 *
 * @packageDocumentation
 */
import { pageSchema, referentialViewSchemas, storedFileSchema } from '@biovigil/contracts';
import {
  m5AlertSchema,
  m5AuthorityQuestionSchema,
  m5ExternalProductSchema,
  m5IngestionRunSchema,
  m5LegacyImportReportSchema,
  m5LicensorDealSchema,
  m5ProductRegistrationSchema,
  m5ReferenceVersionSchema,
  m5RegulatoryItemSchema,
  m5RunStartedSchema,
  m5SearchSchema,
  m5SourceSchema,
  m5WatchlistEntrySchema,
  m5AuthorizationSchema,
  m5BaselineSchema,
  m5DashboardSchema,
  m5MilestonePatchResultSchema,
  m5MilestoneSchema,
  m5MonthlyReportSchema,
  m5NpvRunSchema,
  type M5Scenario,
} from '@biovigil/contracts/m5';
import { z } from 'zod';

export type M5Dashboard = z.infer<typeof m5DashboardSchema>;
export type M5Authorization = z.infer<typeof m5AuthorizationSchema>;
export type M5Baseline = z.infer<typeof m5BaselineSchema>;
export type M5Milestone = z.infer<typeof m5MilestoneSchema>;
export type M5NpvRun = z.infer<typeof m5NpvRunSchema>;
export type M5Report = z.infer<typeof m5MonthlyReportSchema>;
export type M5Product = z.infer<typeof referentialViewSchemas.product>;
export type M5Deal = z.infer<typeof m5LicensorDealSchema>;
export type M5Alert = z.infer<typeof m5AlertSchema>;
export type M5WatchEntry = z.infer<typeof m5WatchlistEntrySchema>;
export type M5ExternalProduct = z.infer<typeof m5ExternalProductSchema>;
export type M5RegItem = z.infer<typeof m5RegulatoryItemSchema>;
export type M5Question = z.infer<typeof m5AuthorityQuestionSchema>;
export type M5Search = z.infer<typeof m5SearchSchema>;
export type M5Source = z.infer<typeof m5SourceSchema>;
export type M5ReferenceVersion = z.infer<typeof m5ReferenceVersionSchema>;
export type M5LegacyReport = z.infer<typeof m5LegacyImportReportSchema>;

/** Erreur d'API (code normalisé, sans PII). */
export class M5ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = 'M5ApiError';
  }
}

/** URL de base de l'API (sans barre oblique finale). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

type Query = Record<string, string | undefined>;

async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  options: { query?: Query; body?: unknown; schema: S; base?: string },
): Promise<z.output<S>> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(options.query ?? {})) if (v !== undefined) params.set(k, v);
  const qs = params.toString();
  const url = `${apiBaseUrl()}${options.base ?? '/api/v1/m5'}${path}${qs ? `?${qs}` : ''}`;
  let response: Response;
  try {
    response = await fetch(url, {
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
    throw new M5ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { error?: { code?: string } }
      | undefined;
    throw new M5ApiError(body?.error?.code ?? 'UNKNOWN', response.status);
  }
  const parsed = options.schema.safeParse(await response.json());
  if (!parsed.success) throw new M5ApiError('CONTRACT', response.status);
  return parsed.data;
}

const listOf = <S extends z.ZodTypeAny>(s: S) =>
  z.object({ items: z.array(s), total: z.number().optional() });

/** Appels de M5. */
export const m5Api = {
  dashboard: (scenario?: M5Scenario, wave?: string) =>
    request('GET', '/dashboard', { query: { scenario, wave }, schema: m5DashboardSchema }),
  authorizations: (productId?: string) =>
    request('GET', '/authorizations', {
      query: { productId },
      schema: listOf(m5AuthorizationSchema),
    }),
  authorization: (id: string) =>
    request('GET', `/authorizations/${id}`, { schema: m5AuthorizationSchema }),
  products: () =>
    request('GET', '/referentials/product', {
      base: '/api/v1/m0',
      query: { limit: '100' },
      schema: pageSchema(referentialViewSchemas.product),
    }),
  baselines: (scenario?: M5Scenario) =>
    request('GET', '/baselines', { query: { scenario }, schema: z.array(m5BaselineSchema) }),
  milestones: (baselineId: string) =>
    request('GET', `/baselines/${baselineId}/milestones`, { schema: z.array(m5MilestoneSchema) }),
  patchMilestone: (id: string, body: { forecastEndDate: string; reason: string }) =>
    request('PATCH', `/milestones/${id}`, { body, schema: m5MilestonePatchResultSchema }),
  npvRuns: () => request('GET', '/npv/runs', { schema: listOf(m5NpvRunSchema) }),
  recalculate: (reason: string) =>
    request('POST', '/npv/recalculate', { body: { reason }, schema: m5NpvRunSchema }),
  reports: () => request('GET', '/reports/monthly', { schema: listOf(m5MonthlyReportSchema) }),
  generateReport: (period: string) =>
    request('POST', '/reports/monthly', { body: { period }, schema: m5MonthlyReportSchema }),
  reportPdfUrl: (id: string) => `${apiBaseUrl()}/api/v1/m5/reports/monthly/${id}/pdf`,
  productRegistration: (id: string) =>
    request('GET', `/products/${id}/registration`, { schema: m5ProductRegistrationSchema }),
  deals: () => request('GET', '/licensor-deals', { schema: listOf(m5LicensorDealSchema) }),
  deal: (id: string) => request('GET', `/licensor-deals/${id}`, { schema: m5LicensorDealSchema }),
  patchDeal: (id: string, body: Record<string, unknown>) =>
    request('PATCH', `/licensor-deals/${id}`, { body, schema: m5LicensorDealSchema }),
  watchlist: () => request('GET', '/watchlist', { schema: listOf(m5WatchlistEntrySchema) }),
  addWatch: (body: Record<string, unknown>) =>
    request('POST', '/watchlist', { body, schema: m5WatchlistEntrySchema }),
  watchProducts: (ingredient?: string) =>
    request('GET', '/watch/products', {
      query: { ingredient },
      schema: listOf(m5ExternalProductSchema),
    }),
  alerts: (severity?: string) =>
    request('GET', '/alerts', { query: { severity }, schema: listOf(m5AlertSchema) }),
  triage: (id: string, body: { decision: string; reason?: string; createTask?: boolean }) =>
    request('POST', `/alerts/${id}/triage`, { body, schema: m5AlertSchema }),
  regItems: (impact?: string) =>
    request('GET', '/regulatory-items', {
      query: { impact },
      schema: listOf(m5RegulatoryItemSchema),
    }),
  regAction: (id: string, action: string, body: Record<string, unknown>) =>
    request('POST', `/regulatory-items/${id}/${action}`, { body, schema: m5RegulatoryItemSchema }),
  questions: () =>
    request('GET', '/authority-questions', { schema: listOf(m5AuthorityQuestionSchema) }),
  patchQuestion: (id: string, body: Record<string, unknown>) =>
    request('PATCH', `/authority-questions/${id}`, { body, schema: m5AuthorityQuestionSchema }),
  searches: (q?: string) =>
    request('GET', '/searches', { query: { q }, schema: listOf(m5SearchSchema) }),
  createSearch: (body: Record<string, unknown>) =>
    request('POST', '/searches', { body, schema: m5SearchSchema }),
  sources: () => request('GET', '/sources', { schema: listOf(m5SourceSchema) }),
  sourceRuns: (code: string) =>
    request('GET', `/sources/${code}/runs`, { schema: listOf(m5IngestionRunSchema) }),
  runSource: (code: string) =>
    request('POST', `/sources/${code}/run`, {
      body: { trigger: 'manual' },
      schema: m5RunStartedSchema,
    }),
  uploadSource: (code: string, body: { fileId: string; retrievedAt: string; sourceUrl?: string }) =>
    request('POST', `/sources/${code}/upload`, { body, schema: m5RunStartedSchema }),
  reference: (kind: 'fees' | 'standards') =>
    request('GET', `/reference/${kind}`, { schema: z.array(m5ReferenceVersionSchema) }),
  legacyImport: (body: { files: string[]; mappingVersion: string; dryRun: boolean }) =>
    request('POST', '/imports/legacy', { body, schema: m5LegacyImportReportSchema }),
  /** Dépôt d'un fichier dans le stockage de M0 (`POST /api/v1/m0/files`, multipart). */
  uploadFile: async (file: File) => {
    const form = new FormData();
    form.set('file', file);
    let response: Response;
    try {
      response = await fetch(`${apiBaseUrl()}/api/v1/m0/files`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-correlation-id': crypto.randomUUID() },
        body: form,
      });
    } catch {
      throw new M5ApiError('NETWORK', 0);
    }
    if (!response.ok) throw new M5ApiError('UNKNOWN', response.status);
    const parsed = storedFileSchema.safeParse(await response.json());
    if (!parsed.success) throw new M5ApiError('CONTRACT', response.status);
    return parsed.data;
  },
};
