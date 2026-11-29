/**
 * Adaptateur M3 de M2 (lot M2-06) : synthèse de la littérature de la période
 * `GET /api/v1/m3/period-summary` (compte de service M2, `m3.period_summary.read` ; sans PII,
 * reproductible à `asOf`), annoncée par l'événement `literature.period_summary.ready`. Réponse
 * validée par le contrat de M3 (schéma strict). Un simulacre ({@link M3PeriodSummaryFake}) sert
 * la route tant que l'API de M3 n'est pas montée.
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';
import { m3PeriodSummaryQuerySchema, m3PeriodSummarySchema } from '@biovigil/contracts/m3';
import type { z } from 'zod';
import type { FetchLike, HttpClientOptions } from '../m1/m1-client.js';

/** Synthèse de période (contrat M3). */
export type M2LiteratureSummary = z.infer<typeof m3PeriodSummarySchema>;
/** Requête de synthèse. */
export type M2LiteratureQuery = z.infer<typeof m3PeriodSummaryQuerySchema>;

/** Port de lecture de la synthèse de M3. */
export interface M3LiteraturePort {
  periodSummary(query: M2LiteratureQuery): Promise<M2LiteratureSummary>;
}

/** Client HTTP de M3. */
export class HttpM3LiteratureClient implements M3LiteraturePort {
  constructor(private readonly opts: Omit<HttpClientOptions, 'pageSize'>) {}

  async periodSummary(query: M2LiteratureQuery): Promise<M2LiteratureSummary> {
    const q = m3PeriodSummaryQuerySchema.parse(query);
    const doFetch = this.opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined) params.set(k, String(v));
    const res = await doFetch(`${this.opts.baseUrl}/api/v1/m3/period-summary?${params}`, {
      headers: { accept: 'application/json', ...(await this.opts.headers?.()) },
    });
    if (!res.ok) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.m3_unavailable', { status: res.status });
    }
    const parsed = m3PeriodSummarySchema.safeParse(await res.json());
    if (!parsed.success) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.m3_contract_mismatch', {
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}:${i.code}`).slice(0, 20),
      });
    }
    return parsed.data;
  }
}

/** Simulacre de `GET /api/v1/m3/period-summary` (données synthétiques). */
export class M3PeriodSummaryFake {
  private readonly summaries: M2LiteratureSummary[] = [];
  readonly requests: URLSearchParams[] = [];

  add(summary: M2LiteratureSummary): this {
    this.summaries.push(m3PeriodSummarySchema.parse(summary));
    return this;
  }

  readonly fetch: FetchLike = async (url) => {
    const u = new URL(url, 'http://m3.test');
    if (u.pathname !== '/api/v1/m3/period-summary') return reply(404, {});
    this.requests.push(u.searchParams);
    const q = m3PeriodSummaryQuerySchema.safeParse(Object.fromEntries(u.searchParams));
    if (!q.success) return reply(400, { code: 'VALIDATION' });
    const s = this.summaries.find(
      (x) => x.substanceId === q.data.substanceId && x.from === q.data.from && x.to === q.data.to,
    );
    if (!s) return reply(404, { code: 'NOT_FOUND' });
    return reply(200, { ...s, asOf: q.data.asOf ?? s.asOf });
  };
}

function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
