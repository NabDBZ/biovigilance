/**
 * Lecture planifiée des API d'agrégats (lot M8-05) : pour chaque endpoint du contrat (et
 * `GET /m1/aggregate/cases`), lit à un `asOf` donné, convertit en faits sans PII, journalise
 * (`m8_aggregate_pull`) et stocke les faits (`m8_fact_daily`).
 *
 * - **Reproductible** : une lecture réussie pour les mêmes paramètres et le même `asOf` n'est pas
 *   rejouée (idempotence) ; le `payloadSha256` identifie la réponse reçue.
 * - **Tolérante** : un endpoint non servi (404/405/501) ou en échec est journalisé
 *   (`not_served` / `failed`) et la lecture continue ; ses indicateurs restent « non disponibles ».
 * - **Sans PII** : une réponse qui ne respecte pas le contrat (dimension interdite, champ
 *   inattendu) est refusée ; seul un code d'erreur est journalisé.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { AGGREGATE_ENDPOINTS, M8_M1_CASES_ENDPOINT, type M8Fact } from '@biovigil/contracts/m8';
import { AggregatePullError, type AggregateSource } from './client.js';
import { aggregateToFacts, caseToFact } from './facts.js';
import type { PullRecord, PullStore } from './store.js';

/** Paramètres d'une exécution. */
export interface PullRunOptions {
  /** Instant de gel de la lecture. */
  asOf: string;
  /** Fenêtre de réception des cas de M1 (dates civiles HE). */
  casesFrom: string;
  casesTo: string;
}

/** Bilan d'un endpoint. */
export interface PullOutcome {
  module: string;
  endpoint: string;
  status: PullRecord['status'] | 'skipped';
  rows: number;
  errorCode?: string;
}

const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** Jour civil HE d'un instant. */
function torontoDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

/** Service de lecture planifiée. */
export class PullService {
  constructor(
    private readonly source: AggregateSource,
    private readonly store: PullStore,
  ) {}

  async runAll(opts: PullRunOptions): Promise<PullOutcome[]> {
    const pulledDay = torontoDay(opts.asOf);
    const out: PullOutcome[] = [];

    // Cas d'EI de M1 (contrat propre à M1, pagination par curseur).
    {
      const params = { asOf: opts.asOf, from: opts.casesFrom, to: opts.casesTo };
      out.push(
        await this.one('m1', 'cases', sha(params), opts.asOf, pulledDay, async () => {
          const cases = await this.source.fetchCases({
            asOf: opts.asOf,
            from: opts.casesFrom,
            to: opts.casesTo,
          });
          const facts = cases.map((c) => caseToFact(c, pulledDay));
          return { facts, payload: cases };
        }),
      );
    }

    for (const def of AGGREGATE_ENDPOINTS) {
      const params = { asOf: opts.asOf };
      out.push(
        await this.one(def.module, def.endpoint, sha(params), opts.asOf, pulledDay, async () => {
          const res = await this.source.fetchAggregate(def, { asOf: opts.asOf });
          return { facts: aggregateToFacts(def, res, pulledDay), payload: res };
        }),
      );
    }
    return out;
  }

  private async one(
    module: string,
    endpoint: string,
    paramsHash: string,
    asOf: string,
    pulledDay: string,
    read: () => Promise<{ facts: M8Fact[]; payload: unknown }>,
  ): Promise<PullOutcome> {
    if (await this.store.hasSucceeded(module, endpoint, paramsHash, asOf)) {
      return { module, endpoint, status: 'skipped', rows: 0 };
    }
    try {
      const { facts, payload } = await read();
      await this.store.record(
        {
          sourceModule: module,
          endpoint,
          paramsHash,
          asOf,
          status: 'succeeded',
          rowCount: facts.length,
          payloadSha256: sha(payload),
          errorCode: null,
        },
        facts,
        pulledDay,
      );
      return { module, endpoint, status: 'succeeded', rows: facts.length };
    } catch (e) {
      const code = e instanceof AggregatePullError ? e.code : 'network';
      const status = code === 'not_served' ? 'not_served' : 'failed';
      const errorCode = e instanceof AggregatePullError && e.status ? `${code}_${e.status}` : code;
      await this.store.record(
        {
          sourceModule: module,
          endpoint,
          paramsHash,
          asOf,
          status,
          rowCount: 0,
          payloadSha256: null,
          errorCode,
        },
        [],
        pulledDay,
      );
      return { module, endpoint, status, rows: 0, errorCode };
    }
  }
}

/** Référence au contrat (documentation) : endpoint de M1. */
export const M1_CASES_PATH = M8_M1_CASES_ENDPOINT.path;
