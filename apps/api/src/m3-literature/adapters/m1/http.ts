/**
 * Adaptateur HTTP de l'API publique de M1 (DC-M3-01, DC-M3-02) pour le compte de service M3
 * (`m1.case.create_from_literature`, `m1.literature_case.search`). Corps et réponses validés par
 * les contrats de M1 ; HTTP 5xx, 429 ou erreur réseau → {@link M1UnavailableError} (file de
 * réessai) ; 4xx → erreur typée sans PII.
 *
 * @packageDocumentation
 */
import { BiovigilError, type RequestContext } from '@biovigil/contracts';
import {
  M3_M1_CASE_SEARCH_ROUTE,
  M3_M1_FROM_LITERATURE_ROUTE,
  m3ConsumedContracts,
} from '@biovigil/contracts/m3';
import {
  M1UnavailableError,
  type M1CaseSearchQuery,
  type M1CaseSearchResult,
  type M1LiteratureCaseBody,
  type M1LiteratureCaseResult,
  type M3M1Port,
} from './m1.port.js';

/** Dépendances de l'adaptateur. */
export interface HttpM1Deps {
  baseUrl: string;
  fetch: (
    url: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ) => Promise<{ status: number; json(): Promise<unknown> }>;
  /** En-têtes d'authentification du compte de service M3 (jeton de service). */
  authHeaders: (ctx: RequestContext) => Promise<Record<string, string>>;
}

/** Port M1 par HTTP. */
export class HttpM3M1Port implements M3M1Port {
  constructor(private readonly deps: HttpM1Deps) {}

  private async call(
    ctx: RequestContext,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<unknown> {
    let res: { status: number; json(): Promise<unknown> };
    try {
      res = await this.deps.fetch(`${this.deps.baseUrl}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          'x-correlation-id': ctx.correlationId,
          ...(await this.deps.authHeaders(ctx)),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new M1UnavailableError('m1.network');
    }
    if (res.status === 429 || res.status >= 500)
      throw new M1UnavailableError(`m1.http_${res.status}`);
    if (res.status >= 400)
      throw new BiovigilError('CONFLICT', 'm3.errors.m1_rejected', { status: res.status });
    return res.json();
  }

  async createCaseFromLiterature(
    ctx: RequestContext,
    body: M1LiteratureCaseBody,
  ): Promise<M1LiteratureCaseResult> {
    const parsed = m3ConsumedContracts.fromLiterature.body.parse(body);
    const out = await this.call(ctx, 'POST', M3_M1_FROM_LITERATURE_ROUTE.path, parsed);
    return m3ConsumedContracts.fromLiterature.result.parse(out);
  }

  async searchCases(ctx: RequestContext, query: M1CaseSearchQuery): Promise<M1CaseSearchResult> {
    const q = m3ConsumedContracts.caseSearch.query.parse(query);
    const qs = new URLSearchParams(
      Object.entries(q).filter(([, v]) => v !== undefined) as [string, string][],
    );
    return m3ConsumedContracts.caseSearch.result.parse(
      await this.call(ctx, 'GET', `${M3_M1_CASE_SEARCH_ROUTE.path}?${qs}`),
    );
  }
}
