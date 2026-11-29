/**
 * Connecteur `recalls` (S09, rappels et avis de sécurité, données ouvertes ; lot M5-16) : JSON FR
 * (`SCRSAMDonneesOuvertes.json`), filtre `Organization` = « Médicaments et produits de santé ».
 * Sortie : `M5Recall`. Colonne manquante : échec sans chargement partiel. Licence : LGO.
 * Mode dégradé : le même fichier téléversé.
 *
 * @packageDocumentation
 */
import { contentHash, diffFields } from '../../runner/runner.js';
import {
  ConnectorError,
  OGL_ATTRIBUTION,
  type ConnectorContext,
  type Observation,
  type RawItem,
  type RunSummary,
  type SourceConnector,
} from '../../runner/types.js';

/** Rappel normalisé. */
export interface RecallNorm {
  nid: string;
  title: string;
  url: string;
  organization: string;
  product: string | null;
  issue: string | null;
  category: string | null;
  recallClass: string | null;
  lastUpdated: string;
  archived: boolean;
  lang: 'fr' | 'en';
}

export const RECALLS_FR_URL =
  'https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/SCRSAMDonneesOuvertes.json';
const DRUGS_ORG_FR = 'Médicaments et produits de santé';
const REQUIRED = ['NID', 'Titre', 'URL', 'Organization', 'Dernière mise à jour'] as const;

/** Connecteur S09. */
export class RecallsConnector implements SourceConnector<Record<string, unknown>[], RecallNorm> {
  readonly key = 'recalls';
  readonly version = '0.1.0';
  readonly defaultCron = '0 6 * * *';
  readonly licence = { id: 'OGL-Canada-2.0' as const, attribution: OGL_ATTRIBUTION };

  async healthcheck(ctx: ConnectorContext) {
    const r = await ctx.http.get(String(ctx.config.url ?? RECALLS_FR_URL));
    return { ok: r.status === 200 };
  }

  private parse(body: Uint8Array): Record<string, unknown>[] {
    let rows: unknown;
    try {
      rows = JSON.parse(new TextDecoder().decode(body));
    } catch {
      throw new ConnectorError('parse_error', 'JSON des rappels invalide');
    }
    if (!Array.isArray(rows)) throw new ConnectorError('format_changed', 'tableau JSON attendu');
    for (const r of rows as Record<string, unknown>[]) {
      for (const k of REQUIRED) {
        if (!(k in r)) throw new ConnectorError('format_changed', `colonne absente : ${k}`);
      }
    }
    return rows as Record<string, unknown>[];
  }

  async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<Record<string, unknown>[]>> {
    const url = String(ctx.config.url ?? RECALLS_FR_URL);
    const r = await ctx.http.get(url);
    if (r.status !== 200) throw new ConnectorError('http_error', `rappels ${r.status}`);
    const stored = await ctx.storeRaw('SCRSAMDonneesOuvertes.json', r.body, 'application/json');
    yield { externalId: url, fetchedAt: new Date(), payload: this.parse(r.body), ...stored };
  }

  async *parseManualUpload(
    file: Uint8Array,
    filename: string,
  ): AsyncIterable<RawItem<Record<string, unknown>[]>> {
    yield {
      externalId: filename,
      fetchedAt: new Date(),
      payload: this.parse(file),
      objectKey: `upload/${filename}`,
      sha256: contentHash(new TextDecoder().decode(file)),
    };
  }

  normalize(item: RawItem<Record<string, unknown>[]>): Observation<RecallNorm>[] {
    return item.payload
      .filter((r) => r.Organization === DRUGS_ORG_FR)
      .map((r) => {
        const s = (k: string) => (r[k] === undefined || r[k] === null ? null : String(r[k]));
        const n: RecallNorm = {
          nid: String(r.NID),
          title: String(r.Titre),
          url: String(r.URL),
          organization: String(r.Organization),
          product: s('Produit'),
          issue: s('Problème'),
          category: s('Catégorie'),
          recallClass: s('Classe de rappel'),
          lastUpdated: String(r['Dernière mise à jour']),
          archived: r.Archivé === true || r.Archivé === '1' || r.Archivé === 'true',
          lang: 'fr',
        };
        return {
          table: 'recalls' as const,
          key: n.nid,
          normalized: n,
          contentHash: contentHash(n),
        };
      });
  }

  diff(prev: RecallNorm | undefined, next: RecallNorm) {
    return diffFields(
      prev as unknown as Record<string, unknown> | undefined,
      next as unknown as Record<string, unknown>,
    );
  }

  toSearchRecord(ctx: ConnectorContext, summary: RunSummary) {
    return {
      source: 'recalls',
      sourceDetail: 'recalls',
      query: 'Organization = « Médicaments et produits de santé »',
      endpointUrl: String(ctx.config.url ?? RECALLS_FR_URL),
      resultsCount: summary.itemsFetched,
      resultSummary: `${summary.itemsNew} nouveaux rappels ; ${summary.itemsChanged} modifiés`,
    };
  }
}
