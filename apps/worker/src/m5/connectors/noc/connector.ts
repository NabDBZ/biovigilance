/**
 * Connecteur `noc` (S04 extraits + S03 API des avis de conformité ; lot M5-12) : l'archive
 * `noc_files.zip` donne les nouveaux `NOC_NUMBER` ; pour ceux qui visent un ingrédient de la
 * liste de veille, le détail est lu par l'API (`noticeofcompliancemain/?id=`). Fichiers sans
 * en-tête ; colonnes configurables (`config.columns`, lisez-moi de 2014, **à confirmer**).
 * Sortie : `M5NocRecord` (alerte `new_noc` côté API). Licence : LGO probable (**à confirmer**).
 *
 * @packageDocumentation
 */
import { csvRecords, isoDay, readZip } from '../../runner/formats.js';
import {
  ConnectorError,
  OGL_ATTRIBUTION,
  type ConnectorContext,
  type RawItem,
} from '../../runner/types.js';
import { BaseConnector, configList, getOk, observe, type FetchedFile } from '../base.js';

/** Adresse par défaut de l'archive (§11.1). */
export const NOC_EXTRACT_URL =
  'https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/notice-compliance/database/noc_files.zip';
/** API des avis de conformité (S03). */
export const NOC_API_BASE = 'https://health-products.canada.ca/api/notice-of-compliance';

/** Colonnes par défaut (à confirmer). */
export const NOC_COLUMNS = {
  'noc_main.txt': [
    'NOC_NUMBER',
    'NOC_DATE',
    'NOC_ON_SUBMISSION_TYPE',
    'NOC_SUBMISSION_CLASS',
    'NOC_IS_SUPPLEMENT',
    'NOC_REASON_SUBMISSION',
    'NOC_PRODUCT_TYPE',
    'NOC_MANUFACTURER_NAME',
  ],
  'noc_din_product.txt': ['NOC_NUMBER', 'NOC_BR_DIN'],
  'noc_product_ingredient.txt': ['NOC_NUMBER', 'NOC_PI_MEDIC_INGR_NAME'],
} as const;

/** AC normalisé. */
export interface NocNorm {
  nocNumber: number;
  nocDate: string | null;
  manufacturerName: string;
  submissionType: string | null;
  submissionClass: string | null;
  isSupplement: boolean | null;
  reasonSubmission: string | null;
  productType: string | null;
  dins: string[];
  ingredients: string[];
}

/** Connecteur S03 + S04. */
export class NocConnector extends BaseConnector<NocNorm[], NocNorm> {
  readonly key = 'noc';
  readonly version = '0.1.0';
  readonly defaultCron = '0 3 * * *';
  readonly licence = { id: 'OGL-Canada-2.0' as const, attribution: OGL_ATTRIBUTION };
  protected readonly search = { source: 'noc', sourceDetail: 'noc' };

  protected urls(ctx: ConnectorContext) {
    return [String(ctx.config.url ?? NOC_EXTRACT_URL)];
  }

  protected async parse(file: FetchedFile, ctx?: ConnectorContext): Promise<NocNorm[]> {
    const zip = readZip(file.body);
    const cols = (ctx?.config.columns ?? {}) as Partial<Record<string, string[]>>;
    const read = (name: keyof typeof NOC_COLUMNS) => {
      const entry = [...zip.keys()].find((k) => k.toLowerCase().endsWith(name));
      if (!entry) throw new ConnectorError('format_changed', `extrait AC : ${name} absent`);
      return csvRecords(
        new TextDecoder().decode(zip.get(entry)),
        cols[name] ?? NOC_COLUMNS[name],
        name,
      );
    };
    const dins = new Map<string, string[]>();
    for (const r of read('noc_din_product.txt')) {
      dins.set(r.NOC_NUMBER as string, [
        ...(dins.get(r.NOC_NUMBER as string) ?? []),
        r.NOC_BR_DIN ?? '',
      ]);
    }
    const ingr = new Map<string, string[]>();
    for (const r of read('noc_product_ingredient.txt')) {
      ingr.set(r.NOC_NUMBER as string, [
        ...(ingr.get(r.NOC_NUMBER as string) ?? []),
        r.NOC_PI_MEDIC_INGR_NAME ?? '',
      ]);
    }
    const watched = configList(ctx, 'ingredients').map((i) => i.toLowerCase());
    const out: NocNorm[] = [];
    for (const m of read('noc_main.txt')) {
      const ingredients = [...new Set(ingr.get(m.NOC_NUMBER as string) ?? [])];
      if (
        watched.length &&
        !ingredients.some((i) => watched.some((w) => i.toLowerCase().includes(w)))
      )
        continue;
      const n: NocNorm = {
        nocNumber: Number(m.NOC_NUMBER),
        nocDate: isoDay(m.NOC_DATE),
        manufacturerName: m.NOC_MANUFACTURER_NAME ?? '',
        submissionType: m.NOC_ON_SUBMISSION_TYPE || null,
        submissionClass: m.NOC_SUBMISSION_CLASS || null,
        isSupplement: m.NOC_IS_SUPPLEMENT ? m.NOC_IS_SUPPLEMENT === 'Y' : null,
        reasonSubmission: m.NOC_REASON_SUBMISSION || null,
        productType: m.NOC_PRODUCT_TYPE || null,
        dins: [...new Set(dins.get(m.NOC_NUMBER as string) ?? [])].filter(Boolean),
        ingredients,
      };
      if (ctx && watched.length && ctx.config.detailFromApi !== false) {
        // Détail S03 pour les AC visant la liste de veille (paramètre `id` = n° d'AC seulement).
        const base = String(ctx.config.apiBase ?? NOC_API_BASE).replace(/\/$/, '');
        const r = await getOk(
          ctx,
          `${base}/noticeofcompliancemain/?lang=en&type=json&id=${n.nocNumber}`,
          'API des AC',
        );
        await ctx.storeRaw(`noc-${n.nocNumber}.json`, r.body, 'application/json');
        const d = JSON.parse(new TextDecoder().decode(r.body)) as
          | Record<string, unknown>[]
          | Record<string, unknown>;
        const row = Array.isArray(d) ? d[0] : d;
        if (row?.noc_manufacturer_name) n.manufacturerName = String(row.noc_manufacturer_name);
        if (row?.noc_submission_class) n.submissionClass = String(row.noc_submission_class);
      }
      out.push(n);
    }
    return out;
  }

  normalize(item: RawItem<NocNorm[]>) {
    return item.payload.map((n) => observe('nocRecords', String(n.nocNumber), n));
  }
}
