/**
 * Connecteur `cv_extract` (S08, extrait de Canada Vigilance, pour M2 ; lot M5-18) : HEAD
 * (`Last-Modified`), puis archive versée **telle quelle** au stockage objet. **Aucun chargement
 * dans les tables de M5** (l'extrait contient des déclarations d'effets indésirables) : une seule
 * observation technique (`rawExtracts`) porte la clé d'objet et la date de couverture, et l'API
 * publie `regwatch.cv_extract.loaded` pour M1 et M2 (INT-14). Fréquence **à confirmer** (QO-2).
 * Le client HTTP protégé livre les octets en entier : la lecture en continu (≈ 344 Mo) relève de
 * son implémentation réseau, non livrée (sources désactivées). Licence : LGO.
 *
 * @packageDocumentation
 */
import { isoDay } from '../../runner/formats.js';
import {
  ConnectorError,
  OGL_ATTRIBUTION,
  type ConnectorContext,
  type RawItem,
} from '../../runner/types.js';
import { BaseConnector, getOk, observe, type FetchedFile } from '../base.js';

/** Archive de l'extrait (§11.1). */
export const CV_EXTRACT_URL =
  'https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/dhp-mps/alt_formats/zip/medeff/databasdon/extract_extrait.zip';

/** Référence de l'extrait (aucune donnée de déclaration). */
export interface CvExtractRef {
  kind: 'cv_extract';
  objectKey: string;
  sha256: string;
  sizeBytes: number;
  coverageTo: string;
}

/** Connecteur S08. */
export class CvExtractConnector extends BaseConnector<CvExtractRef, CvExtractRef> {
  readonly key = 'cv_extract';
  readonly version = '0.1.0';
  readonly defaultCron = '0 1 5 * *';
  readonly licence = { id: 'OGL-Canada-2.0' as const, attribution: OGL_ATTRIBUTION };
  protected readonly search = { source: 'cv_database', sourceDetail: 'cv_extract' };

  protected urls(ctx: ConnectorContext) {
    return [String(ctx.config.url ?? CV_EXTRACT_URL)];
  }

  async hasChanged(ctx: ConnectorContext): Promise<boolean> {
    const known = ctx.config.lastModified;
    if (!known || !ctx.http.head) return true;
    const h = await ctx.http.head(this.urls(ctx)[0] as string);
    return h.headers['last-modified'] !== known;
  }

  override async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<CvExtractRef>> {
    const url = this.urls(ctx)[0] as string;
    const r = await getOk(ctx, url, 'extrait Canada Vigilance');
    if (r.body.byteLength < 4 || r.body[0] !== 0x50 || r.body[1] !== 0x4b) {
      throw new ConnectorError('format_changed', 'extrait Canada Vigilance : archive ZIP attendue');
    }
    const stored = await ctx.storeRaw('extract_extrait.zip', r.body, 'application/zip');
    const coverageTo =
      isoDay(String(ctx.config.coverageTo ?? '')) ??
      isoDay(r.headers['last-modified']) ??
      new Date().toISOString().slice(0, 10);
    yield {
      externalId: url,
      fetchedAt: new Date(),
      payload: { kind: 'cv_extract', ...stored, sizeBytes: r.body.byteLength, coverageTo },
      ...stored,
    };
  }

  protected parse(file: FetchedFile): CvExtractRef {
    throw new ConnectorError(
      'format_changed',
      `téléversement non pris en charge (${file.name}) : M2`,
    );
  }

  normalize(item: RawItem<CvExtractRef>) {
    return [observe('rawExtracts', item.payload.sha256, item.payload)];
  }
}
