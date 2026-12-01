/**
 * Client typé de l'API de M3 (`/api/v1/m3`), construit sur les schémas Zod de
 * `@biovigil/contracts/m3` : chaque entrée est validée avant l'envoi, chaque réponse à la
 * réception (un écart de contrat lève {@link M3ApiError} `CONTRACT`). Modèle :
 * `(core)/documents/_lib/api-client.ts`. Les routes locales de M3 (tableau de bord, issues,
 * sources locales, synthèses) ont leur schéma ici (demande `2026-11-29-m3-montage-api` §4).
 *
 * @packageDocumentation
 */
import { pageSchema } from '@biovigil/contracts';
import {
  m3ArticleDetailSchema,
  m3CoverageSchema,
  m3KpiResponseSchema,
  m3OutcomeSchema,
  m3PeriodSummarySchema,
  m3RunSchema,
  m3ScreeningBodySchema,
  m3ScreeningQueueItemSchema,
  m3ScreeningSchema,
  m3SourceSchema,
  m3StrategySchema,
} from '@biovigil/contracts/m3';
import { z } from 'zod';

export type Strategy = z.infer<typeof m3StrategySchema>;
export type Run = z.infer<typeof m3RunSchema>;
export type QueueItem = z.infer<typeof m3ScreeningQueueItemSchema>;
export type ArticleDetail = z.infer<typeof m3ArticleDetailSchema>;
export type Outcome = z.infer<typeof m3OutcomeSchema>;
export type Source = z.infer<typeof m3SourceSchema>;
export type PeriodSummary = z.infer<typeof m3PeriodSummarySchema>;
export type Kpis = z.infer<typeof m3KpiResponseSchema>;

/** Dossier du tableau de bord (route locale `GET /dashboard`). */
export const dashboardItemSchema = z.object({
  kind: z.enum([
    'strategy',
    'run',
    'screening_l1',
    'screening_l2',
    'case',
    'period_summary',
    'local_source',
  ]),
  id: z.string().uuid(),
  substanceId: z.string().uuid().nullable(),
  label: z.string(),
  state: z.string(),
  dueAt: z.string().nullable(),
  deadlineStatus: z.string().nullable(),
  ownerRole: z.string(),
  nextAction: z.string(),
  href: z.string(),
});
export type DashboardItem = z.infer<typeof dashboardItemSchema>;

const interval = z.object({ from: z.string(), to: z.string() });
/** Ligne du calendrier de couverture. */
export const calendarRowSchema = z.object({
  substanceId: z.string().uuid(),
  sourceId: z.string().uuid(),
  sourceCode: z.string(),
  frequencyDays: z.number().int(),
  runs: z.array(
    z.object({
      id: z.string().uuid(),
      windowFrom: z.string(),
      windowTo: z.string(),
      status: z.string(),
    }),
  ),
  gaps: z.array(interval),
  nextExpected: z.string().nullable(),
});
export type CalendarRow = z.infer<typeof calendarRowSchema>;

export const dashboardSchema = z.object({
  today: z.string(),
  from: z.string(),
  items: z.array(dashboardItemSchema),
  calendar: z.array(calendarRowSchema),
});
export type Dashboard = z.infer<typeof dashboardSchema>;

const periodSummaryRowSchema = z.object({
  id: z.string().uuid(),
  substanceId: z.string().uuid(),
  periodStart: z.string(),
  periodEnd: z.string(),
  coverageOk: z.boolean(),
  readyAt: z.string().nullable(),
  documentVersionId: z.string().nullable(),
});
export type PeriodSummaryRow = z.infer<typeof periodSummaryRowSchema>;

/** Erreur d'appel (code normalisé, clé i18n, statut HTTP). */
export class M3ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly i18nKey?: string,
  ) {
    super(code);
    this.name = 'M3ApiError';
  }
}

/** URL de base de l'API (même origine par défaut). */
export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
}

const BASE = '/api/v1/m3';
const errorBody = z.object({
  error: z.object({ code: z.string(), i18nKey: z.string().optional() }),
});

async function request<S extends z.ZodTypeAny>(
  method: 'GET' | 'POST',
  path: string,
  schema: S,
  options: { query?: Record<string, string | undefined>; body?: unknown } = {},
): Promise<z.output<S>> {
  const qs = new URLSearchParams(
    Object.entries(options.query ?? {}).filter((e): e is [string, string] => e[1] !== undefined),
  );
  const url = `${apiBaseUrl()}${BASE}${path}${qs.size ? `?${qs}` : ''}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'include',
      headers: {
        accept: 'application/json',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new M3ApiError('NETWORK', 0);
  }
  const json: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const e = errorBody.safeParse(json);
    throw new M3ApiError(
      e.success ? e.data.error.code : 'HTTP',
      res.status,
      e.success ? e.data.error.i18nKey : undefined,
    );
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new M3ApiError('CONTRACT', res.status);
  return parsed.data;
}

/** API de M3. */
export const m3Api = {
  dashboard: () => request('GET', '/dashboard', dashboardSchema),
  kpis: (from: string, to: string) =>
    request('GET', '/kpis', m3KpiResponseSchema, { query: { from, to } }),
  strategies: () => request('GET', '/strategies', pageSchema(m3StrategySchema)),
  strategy: async (id: string) => {
    const page = await request('GET', '/strategies', pageSchema(m3StrategySchema));
    const s = page.items.find((x) => x.id === id);
    if (!s) throw new M3ApiError('NOT_FOUND', 404);
    return s;
  },
  sources: () => request('GET', '/sources', pageSchema(m3SourceSchema)),
  runs: () => request('GET', '/runs', pageSchema(m3RunSchema)),
  coverage: (substanceId: string, from: string, to: string) =>
    request('GET', '/coverage', m3CoverageSchema, { query: { substanceId, from, to } }),
  queue: (level: 'L1' | 'L2') =>
    request('GET', '/screening/queue', pageSchema(m3ScreeningQueueItemSchema), {
      query: { level },
    }),
  article: (id: string) => request('GET', `/articles/${id}`, m3ArticleDetailSchema),
  screen: (body: z.input<typeof m3ScreeningBodySchema>) =>
    request('POST', '/screening', m3ScreeningSchema, { body: m3ScreeningBodySchema.parse(body) }),
  outcomes: (type?: string) =>
    request('GET', '/outcomes', z.object({ items: z.array(m3OutcomeSchema), total: z.number() }), {
      query: { type },
    }),
  periodSummaries: () =>
    request(
      'GET',
      '/period-summaries',
      z.object({ items: z.array(periodSummaryRowSchema.passthrough()), total: z.number() }),
    ),
  periodSummary: (substanceId: string, from: string, to: string) =>
    request('GET', '/period-summary', m3PeriodSummarySchema, { query: { substanceId, from, to } }),
};
