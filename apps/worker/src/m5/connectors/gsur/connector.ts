/**
 * Connecteur `gsur` (S05, liste des présentations génériques en cours d'examen ; lot M5-13) :
 * lecture du lien `generic-submissions-under-review-AAAA-MM.xlsx` sur la page, chargement de la
 * 1re feuille, empreinte de ligne (`rowHash`). La liste est **complète** à chaque exécution
 * (`snapshot`) : une entrée absente est signalée `removed` (alerte `gsur_removed` côté API,
 * `removedFromListAsOf`). Date de la liste : fin du mois du nom du fichier (ex. 2026-09 →
 * 2026-09-30). En-têtes configurables (`config.headers`, **à confirmer**). Licence : conditions de
 * Canada.ca (**à confirmer**).
 *
 * @packageDocumentation
 */
import { readXlsxRows, textHash } from '../../runner/formats.js';
import { ConnectorError, type ConnectorContext, type RawItem } from '../../runner/types.js';
import { BaseConnector, getOk, observe, type FetchedFile } from '../base.js';

/** Page de la liste (§11.1). */
export const GSUR_PAGE_URL =
  'https://www.canada.ca/en/health-canada/services/drug-health-product-review-approval/generic-submissions-under-review.html';

/** En-têtes par défaut (à confirmer sur le fichier publié). */
export const GSUR_HEADERS = {
  ingredients: 'Medicinal ingredient(s)',
  companyName: 'Company name',
  therapeuticArea: 'Therapeutic area',
  acceptedYearMonth: 'Year and month accepted into review',
} as const;

/** Entrée normalisée de la GSUR. */
export interface GsurNorm {
  rowHash: string;
  ingredients: string;
  companyName: string | null;
  therapeuticArea: string;
  acceptedYearMonth: string;
  listAsOf: string;
}

/** Dernier jour du mois `AAAA-MM`. */
export function endOfMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

/** Connecteur S05. */
export class GsurConnector extends BaseConnector<GsurNorm[], GsurNorm> {
  readonly key = 'gsur';
  readonly version = '0.1.0';
  readonly defaultCron = '0 4 * * *';
  readonly licence = { id: 'Canada.ca-terms' as const };
  override readonly snapshot = 'genericsUnderReview' as const;
  protected readonly search = { source: 'gsur', sourceDetail: 'gsur' };

  protected urls(ctx: ConnectorContext) {
    return [String(ctx.config.pageUrl ?? GSUR_PAGE_URL)];
  }

  /** Page → lien du fichier XLSX le plus récent → fichier. */
  protected override async fetchFile(ctx: ConnectorContext, url: string): Promise<FetchedFile> {
    const page = new TextDecoder().decode((await getOk(ctx, url, 'page GSUR')).body);
    const links = [
      ...page.matchAll(/href="([^"]*generic-submissions-under-review-(\d{4}-\d{2})\.xlsx)"/g),
    ]
      .map((m) => ({ href: m[1] as string, ym: m[2] as string }))
      .sort((a, b) => b.ym.localeCompare(a.ym));
    const link = links[0];
    if (!link) throw new ConnectorError('format_changed', 'page GSUR : lien XLSX absent');
    const fileUrl = new URL(link.href, url).toString();
    const r = await getOk(ctx, fileUrl, 'fichier GSUR');
    return {
      name: `generic-submissions-under-review-${link.ym}.xlsx`,
      url: fileUrl,
      body: r.body,
      headers: r.headers,
    };
  }

  protected parse(file: FetchedFile, ctx?: ConnectorContext): GsurNorm[] {
    const ym = /(\d{4}-\d{2})\.xlsx$/.exec(file.name)?.[1];
    if (!ym) throw new ConnectorError('format_changed', 'nom du fichier GSUR sans AAAA-MM');
    const listAsOf = endOfMonth(ym);
    const headers = {
      ...GSUR_HEADERS,
      ...((ctx?.config.headers ?? {}) as Partial<typeof GSUR_HEADERS>),
    };
    const rows = readXlsxRows(file.body);
    const headIdx = rows.findIndex((r) => r.some((c) => c === headers.ingredients));
    if (headIdx < 0)
      throw new ConnectorError(
        'format_changed',
        `GSUR : colonne « ${headers.ingredients} » absente`,
      );
    const head = rows[headIdx] as string[];
    const idx = Object.fromEntries(
      Object.entries(headers).map(([k, h]) => {
        const i = head.indexOf(h);
        if (i < 0 && k !== 'companyName')
          throw new ConnectorError('format_changed', `GSUR : colonne « ${h} » absente`);
        return [k, i];
      }),
    ) as Record<keyof typeof GSUR_HEADERS, number>;
    return rows
      .slice(headIdx + 1)
      .filter((r) => (r[idx.ingredients] ?? '').trim() !== '')
      .map((r) => {
        const company = idx.companyName >= 0 ? (r[idx.companyName] ?? '').trim() : '';
        const base = {
          ingredients: (r[idx.ingredients] ?? '').trim(),
          companyName: company && company !== 'Not available' ? company : null,
          therapeuticArea: (r[idx.therapeuticArea] ?? '').trim(),
          acceptedYearMonth: (r[idx.acceptedYearMonth] ?? '').trim(),
        };
        return {
          ...base,
          rowHash: textHash(JSON.stringify(base)),
          listAsOf,
        };
      });
  }

  normalize(item: RawItem<GsurNorm[]>) {
    return item.payload.map((n) => observe('genericsUnderReview', n.rowHash, n));
  }

  /** La date de la liste change chaque mois : seule la ligne compte pour la comparaison. */
  override diff(prev: GsurNorm | undefined, next: GsurNorm) {
    if (!prev) return { kind: 'new' as const };
    return prev.rowHash === next.rowHash ? { kind: 'unchanged' as const } : super.diff(prev, next);
  }
}
