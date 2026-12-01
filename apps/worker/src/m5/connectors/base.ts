/**
 * Base commune des connecteurs à fichiers ou pages de M5 (lots M5-11 à M5-25) : récupération
 * protégée (statut 200 exigé, réponse brute hachée et conservée), même lecteur pour le mode
 * dégradé (téléversement), comparaison champ par champ, `SearchRecord` par exécution.
 *
 * Les champs et colonnes des sources dont le format n'est pas confirmé sont **configurables**
 * (`M5Source.config`) : les valeurs par défaut suivent la documentation publique citée au §16 et
 * restent **à confirmer** ; un écart lève `format_changed` (aucun chargement partiel).
 *
 * @packageDocumentation
 */
import { contentHash, diffFields, sha256 } from '../runner/runner.js';
import {
  ConnectorError,
  type ConnectorContext,
  type HttpResponse,
  type Observation,
  type ObservationTable,
  type RawItem,
  type RunSummary,
  type SearchRecordDraft,
  type SourceConnector,
  type SourceLicence,
} from '../runner/types.js';

/** Fichier récupéré. */
export interface FetchedFile {
  name: string;
  url: string;
  body: Uint8Array;
  headers: Record<string, string>;
}

/** Observation simple (empreinte calculée). */
export function observe<N>(table: ObservationTable, key: string, normalized: N): Observation<N> {
  return { table, key, normalized, contentHash: contentHash(normalized) };
}

/** GET protégé : statut 200 exigé. */
export async function getOk(
  ctx: ConnectorContext,
  url: string,
  what: string,
): Promise<HttpResponse> {
  const r = await ctx.http.get(url);
  if (r.status !== 200) throw new ConnectorError('http_error', `${what} ${r.status}`);
  return r;
}

/** Base des connecteurs. */
export abstract class BaseConnector<R, N> implements SourceConnector<R, N> {
  abstract readonly key: string;
  abstract readonly version: string;
  abstract readonly defaultCron: string;
  abstract readonly licence: SourceLicence;
  readonly snapshot?: ObservationTable;
  /** Source et détail du `SearchRecord`. */
  protected abstract readonly search: { source: string; sourceDetail: string };

  /** Adresses à récupérer (configurables). */
  protected abstract urls(ctx: ConnectorContext): string[];
  /** Lecture d'un fichier (aussi utilisée en mode dégradé). */
  protected abstract parse(file: FetchedFile, ctx?: ConnectorContext): R | Promise<R>;
  abstract normalize(item: RawItem<R>): Observation<N>[];

  /** Récupération d'un fichier (surchargée pour les sources à plusieurs étapes). */
  protected async fetchFile(ctx: ConnectorContext, url: string): Promise<FetchedFile> {
    const r = await getOk(ctx, url, this.key);
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'index.html');
    return { name, url, body: r.body, headers: r.headers };
  }

  protected mime(name: string): string {
    if (name.endsWith('.zip')) return 'application/zip';
    if (name.endsWith('.json')) return 'application/json';
    if (name.endsWith('.xml')) return 'application/xml';
    if (name.endsWith('.pdf')) return 'application/pdf';
    if (name.endsWith('.xlsx'))
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (name.endsWith('.csv')) return 'text/csv';
    return 'text/html';
  }

  async healthcheck(ctx: ConnectorContext) {
    const url = this.urls(ctx)[0];
    if (!url) return { ok: false, detail: 'aucune adresse configurée' };
    const r = await ctx.http.get(url);
    return { ok: r.status === 200 };
  }

  async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<R>> {
    for (const url of this.urls(ctx)) {
      const file = await this.fetchFile(ctx, url);
      const stored = await ctx.storeRaw(file.name, file.body, this.mime(file.name));
      yield {
        externalId: url,
        fetchedAt: new Date(),
        payload: await this.parse(file, ctx),
        ...stored,
      };
    }
  }

  async *parseManualUpload(file: Uint8Array, filename: string): AsyncIterable<RawItem<R>> {
    yield {
      externalId: filename,
      fetchedAt: new Date(),
      payload: await this.parse({
        name: filename,
        url: `upload:${filename}`,
        body: file,
        headers: {},
      }),
      objectKey: `upload/${filename}`,
      sha256: sha256(file),
    };
  }

  diff(prev: N | undefined, next: N) {
    return diffFields(
      prev as unknown as Record<string, unknown> | undefined,
      next as unknown as Record<string, unknown>,
    );
  }

  /** Requête consignée (texte lisible, sans PII). */
  protected query(ctx: ConnectorContext): string {
    return this.urls(ctx).join(' ; ');
  }

  toSearchRecord(ctx: ConnectorContext, summary: RunSummary): SearchRecordDraft {
    const url = this.urls(ctx)[0];
    return {
      ...this.search,
      query: this.query(ctx),
      ...(url ? { endpointUrl: url } : {}),
      resultsCount: summary.itemsFetched,
      resultSummary: `${summary.itemsNew} nouveaux ; ${summary.itemsChanged} modifiés ou retirés`,
    };
  }
}

/** Liste de chaînes d'une configuration. */
export function configList(ctx: ConnectorContext | undefined, key: string): string[] {
  const v = ctx?.config[key];
  return Array.isArray(v) ? v.map(String) : [];
}
