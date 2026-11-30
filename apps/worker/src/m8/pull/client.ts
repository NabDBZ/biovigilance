/**
 * Client HTTP des API d'agrégats lues par M8 (lot M8-05). M8 ne lit jamais la base d'un autre
 * module : seulement ces API, sous le compte de service de M8 (permissions techniques
 * `core.aggregate.read`, `m1..m7.aggregate.read`).
 *
 * Chaque réponse est validée par les contrats (schémas stricts) puis contrôlée par
 * `aggregateIssues` : une dimension interdite (PII) ou non déclarée, ou un champ inattendu,
 * fait échouer la lecture (`contract_mismatch`) sans recopier la valeur reçue.
 *
 * @packageDocumentation
 */
import { aggregateCasesResponseSchema, type AggregateCase } from '@biovigil/contracts/m1';
import {
  aggregateIssues,
  aggregateResponseSchema,
  type AggregateEndpointDef,
  type AggregateResponse,
} from '@biovigil/contracts/m8';

/** Erreur de lecture : code stable, jamais le contenu reçu. */
export class AggregatePullError extends Error {
  constructor(
    readonly code: 'not_served' | 'http_error' | 'contract_mismatch' | 'network',
    readonly status?: number,
  ) {
    super(`aggregate_pull_${code}${status ? `_${status}` : ''}`);
  }
}

/** `fetch` minimal (injection des doubles). */
export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Requête de lecture. */
export interface PullQuery {
  /** Instant de gel (reproductible). */
  asOf: string;
  from?: string;
  to?: string;
}

/** Port de lecture des agrégats (remplaçable par un simulacre). */
export interface AggregateSource {
  fetchAggregate(def: AggregateEndpointDef, q: PullQuery): Promise<AggregateResponse>;
  fetchCases(q: PullQuery & { from: string; to: string }): Promise<AggregateCase[]>;
}

/** Options du client HTTP. */
export interface HttpAggregateSourceOptions {
  baseUrl: string;
  /** Jeton du compte de service de M8 (jamais journalisé). */
  token: string;
  fetch?: FetchLike;
  pageSize?: number;
}

/** Client HTTP des API d'agrégats. */
export class HttpAggregateSource implements AggregateSource {
  constructor(private readonly opts: HttpAggregateSourceOptions) {}

  private async get(path: string, params: Record<string, string | undefined>): Promise<unknown> {
    const doFetch = this.opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, v);
    let res: Awaited<ReturnType<FetchLike>>;
    try {
      res = await doFetch(`${this.opts.baseUrl}${path}?${qs}`, {
        headers: { accept: 'application/json', authorization: `Bearer ${this.opts.token}` },
      });
    } catch {
      throw new AggregatePullError('network');
    }
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      throw new AggregatePullError('not_served', res.status);
    }
    if (!res.ok) throw new AggregatePullError('http_error', res.status);
    return res.json();
  }

  async fetchAggregate(def: AggregateEndpointDef, q: PullQuery): Promise<AggregateResponse> {
    const body = await this.get(def.path, { asOf: q.asOf, from: q.from, to: q.to });
    const parsed = aggregateResponseSchema.safeParse(body);
    if (
      !parsed.success ||
      parsed.data.module !== def.module ||
      parsed.data.endpoint !== def.endpoint ||
      aggregateIssues(parsed.data, def).length > 0
    ) {
      throw new AggregatePullError('contract_mismatch');
    }
    return parsed.data;
  }

  async fetchCases(q: PullQuery & { from: string; to: string }): Promise<AggregateCase[]> {
    const out: AggregateCase[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10_000; page++) {
      const body = await this.get('/api/v1/m1/aggregate/cases', {
        asOf: q.asOf,
        receivedFrom: q.from,
        receivedTo: q.to,
        limit: String(this.opts.pageSize ?? 200),
        cursor,
      });
      const parsed = aggregateCasesResponseSchema.safeParse(body);
      if (!parsed.success) throw new AggregatePullError('contract_mismatch');
      out.push(...parsed.data.items);
      cursor = parsed.data.nextCursor;
      if (!cursor) return out;
    }
    throw new AggregatePullError('http_error');
  }
}
