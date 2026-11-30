/**
 * Client typé de l'API de M8 (`/api/v1/m8`), construit sur les schémas Zod de
 * `@biovigil/contracts/m8` : chaque réponse est validée à la réception (écart de contrat :
 * {@link M8ApiError} `CONTRACT`). Modèle : `(supply)/m4/_lib/api-client.ts`. Aucune PII : les
 * réponses ne contiennent que des valeurs d'indicateurs, des définitions et des métadonnées.
 *
 * @packageDocumentation
 */
import {
  m8DashboardViewSchema,
  m8DrilldownSchema,
  m8ExecReportListSchema,
  m8ExportResultSchema,
  m8MetricListSchema,
  m8SnapshotListSchema,
  m8SnapshotViewSchema,
  type M8Dashboard,
  type M8MetricSeries,
  type M8ExportRequest,
} from '@biovigil/contracts/m8';
import type { z } from 'zod';

export type M8DashboardData = z.infer<typeof m8DashboardViewSchema>;
export type M8MetricList = z.infer<typeof m8MetricListSchema>;
export type M8MetricDefinitionData = M8MetricList['items'][number];
export type M8SeriesData = M8MetricSeries;
export type M8SnapshotData = z.infer<typeof m8SnapshotViewSchema>;
export type M8ExecReportData = z.infer<typeof m8ExecReportListSchema>['items'][number];
export type M8ExportData = z.infer<typeof m8ExportResultSchema>;

/** Erreur d'API (code normalisé, sans PII). */
export class M8ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = 'M8ApiError';
  }
}

/** URL de base de l'API (sans barre oblique finale). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

/** Filtres communs des écrans (§7). */
export interface StatsFilters {
  from: string;
  to: string;
  compareFrom?: string;
  compareTo?: string;
  granularity: 'week' | 'month' | 'quarter' | 'year';
  presentationId?: string;
  substanceId?: string;
  ruleCode?: string;
}

function query(filters: StatsFilters): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (typeof v === 'string' && v.trim() !== '') p.set(k, v.trim());
  }
  return p.toString();
}

async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST',
  path: string,
  options: { body?: unknown; schema: S },
): Promise<z.output<S>> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/m8${path}`, {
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
    throw new M8ApiError('NETWORK', 0);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { error?: { code?: string } }
      | undefined;
    throw new M8ApiError(body?.error?.code ?? 'UNKNOWN', response.status);
  }
  const parsed = options.schema.safeParse(await response.json());
  if (!parsed.success) throw new M8ApiError('CONTRACT', response.status);
  return parsed.data;
}

/** Appels de l'API de M8. */
export const m8Api = {
  metrics: () => request('GET', '/metrics', { schema: m8MetricListSchema }),
  dashboard: (name: M8Dashboard, filters: StatsFilters) =>
    request('GET', `/dashboards/${name}?${query(filters)}`, { schema: m8DashboardViewSchema }),
  drilldown: (code: string, from: string, to: string) =>
    request('GET', `/drilldown/${code}?${new URLSearchParams({ from, to }).toString()}`, {
      schema: m8DrilldownSchema,
    }),
  snapshots: () => request('GET', '/snapshots', { schema: m8SnapshotListSchema }),
  snapshot: (id: string) => request('GET', `/snapshots/${id}`, { schema: m8SnapshotViewSchema }),
  execReports: () => request('GET', '/exec-reports', { schema: m8ExecReportListSchema }),
  createExport: (
    body: Pick<M8ExportRequest, 'metrics' | 'filters' | 'format' | 'audience' | 'locale'>,
  ) => request('POST', '/exports', { body, schema: m8ExportResultSchema }),
};
