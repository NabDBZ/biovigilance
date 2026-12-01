/**
 * Interface commune des connecteurs de veille de M5 (spec §11.2, lot M5-07).
 *
 * Chaque connecteur est une classe autonome (`src/m5/connectors/<clé>/`). Il ne fait **aucun appel
 * réseau direct** : il passe par un {@link GuardedHttpClient} (liste d'hôtes autorisés, délai,
 * reprises, User-Agent générique « BioVigil/<version> »). Par défaut, les sources sont
 * **désactivées** et le client est {@link DisabledHttpClient} (QO-57) ; les tests utilisent
 * {@link FixtureHttpClient} avec des jeux figés synthétiques.
 *
 * @packageDocumentation
 */

/** Code de source du catalogue (§11.1). */
export type SourceCode = `S${string}`;

/** Réponse HTTP minimale. */
export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}

/** Client HTTP protégé. */
export interface GuardedHttpClient {
  get(url: string, init?: { headers?: Record<string, string> }): Promise<HttpResponse>;
  head?(url: string): Promise<HttpResponse>;
  /** Requête JSON (connexion d'une API authentifiée, ex. S10). */
  post?(
    url: string,
    body: unknown,
    init?: { headers?: Record<string, string> },
  ): Promise<HttpResponse>;
}

/** Erreur réseau ou de format d'un connecteur (message sans PII). */
export class ConnectorError extends Error {
  constructor(
    readonly code:
      | 'network_disabled'
      | 'host_not_allowed'
      | 'http_error'
      | 'format_changed'
      | 'parse_error',
    message: string,
  ) {
    super(message);
    this.name = 'ConnectorError';
  }
}

/** Client par défaut : aucun appel réseau (sources désactivées, QO-57). */
export class DisabledHttpClient implements GuardedHttpClient {
  async get(url: string): Promise<HttpResponse> {
    throw new ConnectorError('network_disabled', `appel réseau désactivé (${new URL(url).host})`);
  }

  async head(url: string): Promise<HttpResponse> {
    return this.get(url);
  }

  async post(url: string): Promise<HttpResponse> {
    return this.get(url);
  }
}

/** Doublure : réponses figées par URL ; refuse tout hôte non listé. */
export class FixtureHttpClient implements GuardedHttpClient {
  readonly calls: string[] = [];
  constructor(
    private readonly fixtures: Record<
      string,
      | string
      | Uint8Array
      | { status: number; body: string; headers?: Record<string, string> }
      | (() =>
          | string
          | Uint8Array
          | { status: number; body: string; headers?: Record<string, string> })
    >,
  ) {}

  async head(url: string): Promise<HttpResponse> {
    const r = await this.get(`HEAD ${url}`);
    return r;
  }

  async post(url: string): Promise<HttpResponse> {
    return this.get(`POST ${url}`);
  }

  async get(url: string): Promise<HttpResponse> {
    this.calls.push(url);
    const raw = this.fixtures[url];
    const f = typeof raw === 'function' ? raw() : raw;
    if (f === undefined)
      throw new ConnectorError('host_not_allowed', `aucune réponse figée pour ${url}`);
    if (typeof f === 'object' && 'status' in f) {
      return { status: f.status, headers: f.headers ?? {}, body: new TextEncoder().encode(f.body) };
    }
    return {
      status: 200,
      headers: {},
      body: typeof f === 'string' ? new TextEncoder().encode(f) : f,
    };
  }
}

/** Contexte d'exécution. */
export interface ConnectorContext {
  sourceCode: SourceCode;
  runId: string;
  since?: Date;
  config: Record<string, unknown>;
  http: GuardedHttpClient;
  storeRaw(
    name: string,
    body: Uint8Array,
    mime: string,
  ): Promise<{ objectKey: string; sha256: string }>;
  log: { info(msg: string, meta?: Record<string, unknown>): void };
  signal: AbortSignal;
  /** Secret d'une source (compte de service S10), lu par `@biovigil/config` ; jamais journalisé. */
  secret?(name: string): string | undefined;
}

/** Élément brut récupéré. */
export interface RawItem<T> {
  externalId: string;
  fetchedAt: Date;
  payload: T;
  objectKey: string;
  sha256: string;
}

/** Changement d'une observation. */
export interface ChangeSet {
  kind: 'new' | 'changed' | 'removed' | 'unchanged';
  fields?: { field: string; old?: unknown; new?: unknown }[];
}

/** Table de M5 visée par une observation. */
export type ObservationTable =
  | 'externalProducts'
  | 'recalls'
  | 'regulatoryItems'
  | 'genericsUnderReview'
  | 'shortages'
  | 'nocRecords'
  | 'patents'
  | 'dataProtection'
  /** Écarts de réconciliation S01 / S02 (aucune table : rapport). */
  | 'reconciliation'
  /** Extrait brut transmis à un autre module (S08 → M2 ; aucune table M5). */
  | 'rawExtracts';

/** Observation normalisée (une ligne d'une table de M5). */
export interface Observation<N> {
  table: ObservationTable;
  key: string;
  normalized: N;
  contentHash: string;
}

/** Résumé d'une exécution (pour le `SearchRecord`). */
export interface RunSummary {
  itemsFetched: number;
  itemsNew: number;
  itemsChanged: number;
}

/** Entrée de `SearchRecord` produite par le connecteur (un par exécution). */
export interface SearchRecordDraft {
  source: string;
  sourceDetail: string;
  query: string;
  endpointUrl?: string;
  resultsCount: number;
  resultSummary: string;
}

/** Licence de la source. */
export interface SourceLicence {
  id: 'OGL-Canada-2.0' | 'Canada.ca-terms' | 'reproduction-order' | 'unknown';
  attribution?: string;
}

/** Connecteur de source. */
export interface SourceConnector<TRaw, TNorm> {
  readonly key: string;
  readonly version: string;
  readonly defaultCron: string;
  readonly licence: SourceLicence;
  /**
   * Table d'une liste livrée en entier à chaque exécution : les clés précédentes absentes sont
   * signalées `removed` par le moteur.
   */
  readonly snapshot?: ObservationTable;
  healthcheck(ctx: ConnectorContext): Promise<{ ok: boolean; detail?: string }>;
  hasChanged?(ctx: ConnectorContext): Promise<boolean>;
  fetch(ctx: ConnectorContext): AsyncIterable<RawItem<TRaw>>;
  normalize(item: RawItem<TRaw>): Observation<TNorm>[];
  diff(prev: TNorm | undefined, next: TNorm): ChangeSet;
  toSearchRecord(ctx: ConnectorContext, summary: RunSummary): SearchRecordDraft;
  parseManualUpload?(file: Uint8Array, filename: string): AsyncIterable<RawItem<TRaw>>;
}

/** Attribution de la Licence du gouvernement ouvert (REQ-M5-024). */
export const OGL_ATTRIBUTION =
  'Contient de l’information visée par la Licence du gouvernement ouvert – Canada';
