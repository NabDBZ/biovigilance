/**
 * Simulacre de l'API agrégée de M1 (`GET /api/v1/m1/aggregate/cases`, DC-M2-03) pour les tests
 * et la démonstration, tant que l'API réelle (lot M1-32) n'est pas montée. À la manière d'un
 * gestionnaire MSW : il valide la chaîne de requête par le contrat de M1, applique la période de
 * réception et l'instant `asOf` (seules les versions verrouillées à `asOf` sont rendues :
 * reproductibilité), pagine par curseur et revalide la réponse par le schéma du contrat.
 *
 * Données synthétiques seulement.
 *
 * @packageDocumentation
 */
import { m2M1AggregateContract } from '@biovigil/contracts/m2';
import type { FetchLike, M2AggregateCase } from './m1-client.js';

/** Version de cas servie par le simulacre. */
export interface FakeCaseVersion {
  case: M2AggregateCase;
  /** Substance du cas (M1 la déduit des produits suspects). */
  substanceId: string;
  /** Instant de verrouillage de la version. */
  lockedAt: string;
}

/** Simulacre : un `fetch` qui sert la route agrégée de M1. */
export class M1AggregateFake {
  readonly versions: FakeCaseVersion[] = [];
  /** Requêtes reçues (contrôle des filtres). */
  readonly requests: URLSearchParams[] = [];

  add(...versions: FakeCaseVersion[]): this {
    this.versions.push(...versions);
    return this;
  }

  readonly fetch: FetchLike = async (url) => {
    const u = new URL(url, 'http://m1.test');
    if (u.pathname !== '/api/v1/m1/aggregate/cases') return reply(404, {});
    this.requests.push(u.searchParams);
    const q = m2M1AggregateContract.query.safeParse(Object.fromEntries(u.searchParams));
    if (!q.success) return reply(400, { code: 'VALIDATION' });
    const { receivedFrom, receivedTo, asOf, substanceId } = q.data;
    // Dernière version verrouillée à `asOf` de chaque cas.
    const latest = new Map<string, FakeCaseVersion>();
    for (const v of this.versions) {
      if (v.lockedAt > asOf) continue;
      if (substanceId && v.substanceId !== substanceId) continue;
      const prev = latest.get(v.case.caseId);
      if (!prev || prev.case.versionNo < v.case.versionNo) latest.set(v.case.caseId, v);
    }
    const day = (iso: string) => iso.slice(0, 10);
    const items = [...latest.values()]
      .map((v) => v.case)
      .filter((c) => day(c.receivedAt) >= receivedFrom && day(c.receivedAt) <= receivedTo)
      .sort((a, b) => (a.caseId < b.caseId ? -1 : 1));
    const start = q.data.cursor ? Number(q.data.cursor) : 0;
    const limit = q.data.limit ?? 50;
    const page = items.slice(start, start + limit);
    const body = m2M1AggregateContract.response.parse({
      asOf,
      receivedFrom,
      receivedTo,
      items: page,
      total: items.length,
      ...(start + limit < items.length ? { nextCursor: String(start + limit) } : {}),
    });
    return reply(200, body);
  };
}

function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
