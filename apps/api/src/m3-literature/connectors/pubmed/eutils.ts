/**
 * Client HTTP des E-utilities du NCBI (REQ-M3-020, spec §11) :
 * - paramètres `tool`, `email` (boîte générique du développeur, enregistrée auprès du NCBI) et
 *   `api_key` (si configurée) dans **chaque** appel ;
 * - limiteur de débit à fenêtre glissante : 8 requêtes/s avec clé, 2/s sans clé (marge sous 10
 *   et 3) ;
 * - ESearch avec serveur d'historique (`usehistory=y`, `datetype=edat`, `mindate`, `maxdate`),
 *   EFetch XML en POST par lots ;
 * - HTTP 429 et 5xx : 3 tentatives avec délai croissant (30 s, 2 min, 10 min), puis erreur.
 *
 * **Désactivé par défaut** (P-15, QO-56) : {@link createPubmedConnector} renvoie un connecteur
 * désactivé tant que `M3_PUBMED_ENABLED=true` et `M3_PUBMED_EMAIL` ne sont pas fournis ; aucun
 * appel réseau en test (les tests injectent `fetch`).
 *
 * Sémantique de `edat` (date d'entrée Entrez) : non vérifiable dans cette session (réseau
 * restreint). Valeur prudente du §11 : la requête couvre `windowFrom − 7 j` à `windowTo`
 * ({@link PUBMED_EDAT_OVERLAP_DAYS}) ; le dédoublonnage absorbe le chevauchement, la fenêtre
 * consignée reste contiguë.
 *
 * @packageDocumentation
 */
import type { IsoDate } from '@biovigil/contracts';
import {
  DisabledPubmedConnector,
  PubmedError,
  type PubmedConnector,
  type PubmedSearchResult,
} from './connector.js';

/** Base des E-utilities. */
export const EUTILS_BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
/** Taille d'un lot EFetch. */
export const PUBMED_EFETCH_BATCH = 200;
/** Chevauchement prudent de la requête sur `edat` (spec §11, à confirmer). */
export const PUBMED_EDAT_OVERLAP_DAYS = 7;
/** Délais des reprises (429, 5xx). */
export const PUBMED_RETRY_DELAYS_MS = [30_000, 120_000, 600_000] as const;

/** Limiteur de débit à fenêtre glissante d'une seconde. */
export class SlidingWindowRateLimiter {
  private readonly stamps: number[] = [];

  constructor(
    readonly maxPerSecond: number,
    private readonly now: () => number,
    private readonly sleep: (ms: number) => Promise<void>,
  ) {}

  /** Attend qu'une requête soit permise, puis la réserve. */
  async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      while (this.stamps.length && (this.stamps[0] as number) <= t - 1000) this.stamps.shift();
      if (this.stamps.length < this.maxPerSecond) {
        this.stamps.push(t);
        return;
      }
      await this.sleep((this.stamps[0] as number) + 1000 - t);
    }
  }
}

/** Configuration du client. */
export interface EutilsConfig {
  tool: string;
  email: string;
  apiKey?: string;
  baseUrl?: string;
}

/** Dépendances injectables (tests). */
export interface EutilsDeps {
  fetch: (
    url: string,
    init: { method: 'POST'; body: URLSearchParams; headers: Record<string, string> },
  ) => Promise<{
    status: number;
    text(): Promise<string>;
  }>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const ncbiDate = (d: IsoDate) => d.replace(/-/g, '/');

/** Connecteur E-utilities. */
export class EutilsPubmedConnector implements PubmedConnector {
  readonly enabled = true;
  readonly limiter: SlidingWindowRateLimiter;

  constructor(
    private readonly config: EutilsConfig,
    private readonly deps: EutilsDeps,
  ) {
    this.limiter = new SlidingWindowRateLimiter(config.apiKey ? 8 : 2, deps.now, deps.sleep);
  }

  private async call(endpoint: string, params: Record<string, string>): Promise<string> {
    const body = new URLSearchParams({
      ...params,
      tool: this.config.tool,
      email: this.config.email,
      ...(this.config.apiKey ? { api_key: this.config.apiKey } : {}),
    });
    const url = `${this.config.baseUrl ?? EUTILS_BASE}/${endpoint}`;
    for (let attempt = 0; ; attempt++) {
      await this.limiter.acquire();
      let status: number;
      let payload = '';
      try {
        const res = await this.deps.fetch(url, {
          method: 'POST',
          body,
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
        });
        status = res.status;
        payload = await res.text();
      } catch {
        status = 0;
      }
      if (status >= 200 && status < 300) return payload;
      const retryable = status === 0 || status === 429 || status >= 500;
      const code = status === 0 ? 'pubmed.network' : `pubmed.http_${status}`;
      const delay = PUBMED_RETRY_DELAYS_MS[attempt];
      if (!retryable || delay === undefined) throw new PubmedError(code, retryable);
      await this.deps.sleep(delay);
    }
  }

  async esearch(term: string, window: { from: IsoDate; to: IsoDate }): Promise<PubmedSearchResult> {
    const out = await this.call('esearch.fcgi', {
      db: 'pubmed',
      term,
      usehistory: 'y',
      datetype: 'edat',
      mindate: ncbiDate(window.from),
      maxdate: ncbiDate(window.to),
      retmax: '0',
      retmode: 'json',
    });
    let r: { esearchresult?: { count?: string; webenv?: string; querykey?: string } };
    try {
      r = JSON.parse(out) as typeof r;
    } catch {
      throw new PubmedError('pubmed.invalid_response', true);
    }
    const e = r.esearchresult;
    if (!e?.count || !e.webenv || !e.querykey)
      throw new PubmedError('pubmed.invalid_response', true);
    return { count: Number(e.count), webEnv: e.webenv, queryKey: e.querykey };
  }

  async efetch(history: PubmedSearchResult, retstart: number, retmax: number): Promise<string> {
    return this.call('efetch.fcgi', {
      db: 'pubmed',
      WebEnv: history.webEnv,
      query_key: history.queryKey,
      retstart: String(retstart),
      retmax: String(Math.min(retmax, PUBMED_EFETCH_BATCH)),
      retmode: 'xml',
    });
  }
}

/** Connecteur selon l'environnement : désactivé par défaut (aucune clé, aucun appel). */
export function createPubmedConnector(
  env: Record<string, string | undefined>,
  deps?: EutilsDeps,
): PubmedConnector {
  if (env.M3_PUBMED_ENABLED !== 'true' || !env.M3_PUBMED_EMAIL || !deps) {
    return new DisabledPubmedConnector();
  }
  return new EutilsPubmedConnector(
    {
      tool: env.M3_PUBMED_TOOL ?? 'biovigil',
      email: env.M3_PUBMED_EMAIL,
      ...(env.M3_PUBMED_API_KEY ? { apiKey: env.M3_PUBMED_API_KEY } : {}),
    },
    deps,
  );
}
