/**
 * Adaptateur M1 de M2 (lot M2-06 ; DC-M2-03) : client de l'API agrégée des cas
 * `GET /api/v1/m1/aggregate/cases` (sans PII, reproductible à `asOf`). M2 ne lit jamais la base
 * de M1. La requête et chaque page de réponse sont validées par le **contrat de M1** (schémas
 * stricts : un champ inattendu, PII comprise, fait échouer la lecture) ; la pagination par
 * curseur est suivie jusqu'au bout.
 *
 * @packageDocumentation
 */
import { BiovigilError } from '@biovigil/contracts';
import { m2M1AggregateContract, type M2M1AggregateQuery } from '@biovigil/contracts/m2';
import type { z } from 'zod';

/** Cas agrégé (contrat M1). */
export type M2AggregateCase = z.infer<typeof m2M1AggregateContract.case>;

/** Requête envoyée à M1 (sans pagination ; conservée dans l'instantané). */
export type M2CaseQuery = Omit<M2M1AggregateQuery, 'cursor' | 'limit'>;

/** Port de lecture des cas de M1. */
export interface M1CasePort {
  fetchCases(query: M2CaseQuery): Promise<M2AggregateCase[]>;
}

/** `fetch` minimal (injection des doubles). */
export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** Options du client HTTP. */
export interface HttpClientOptions {
  /** Base de l'API (ex. `http://localhost:3000`). */
  baseUrl: string;
  fetch?: FetchLike;
  /** En-têtes d'authentification du compte de service M2 (`m1.aggregate.read`). */
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  /** Taille de page demandée (≤ 200). */
  pageSize?: number;
}

/** Client HTTP de l'API agrégée de M1. */
export class HttpM1AggregateClient implements M1CasePort {
  constructor(private readonly opts: HttpClientOptions) {}

  async fetchCases(query: M2CaseQuery): Promise<M2AggregateCase[]> {
    const q = m2M1AggregateContract.query.parse({ ...query, limit: this.opts.pageSize ?? 200 });
    const doFetch = this.opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    const out: M2AggregateCase[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10_000; page++) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries({ ...q, ...(cursor ? { cursor } : {}) })) {
        if (v !== undefined) params.set(k, String(v));
      }
      const res = await doFetch(`${this.opts.baseUrl}/api/v1/m1/aggregate/cases?${params}`, {
        headers: { accept: 'application/json', ...(await this.opts.headers?.()) },
      });
      if (!res.ok) {
        throw new BiovigilError('INVALID_STATE', 'm2.errors.m1_unavailable', {
          status: res.status,
        });
      }
      const parsed = m2M1AggregateContract.response.safeParse(await res.json());
      if (!parsed.success) {
        // Écart de contrat (PII comprise) : refus, sans recopier la valeur reçue.
        throw new BiovigilError('INVALID_STATE', 'm2.errors.m1_contract_mismatch', {
          issues: parsed.error.issues.map((i) => `${i.path.join('.')}:${i.code}`).slice(0, 20),
        });
      }
      out.push(...parsed.data.items);
      cursor = parsed.data.nextCursor;
      if (!cursor) return out;
    }
    throw new BiovigilError('INVALID_STATE', 'm2.errors.m1_unavailable', { reason: 'pagination' });
  }
}
