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
import { pageSchema, referentialViewSchemas } from '@biovigil/contracts';
import {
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
};
