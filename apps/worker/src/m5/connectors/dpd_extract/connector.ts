/**
 * Connecteur `dpd_extract` (S02, extraits de la BDPP ; lot M5-11) : `hasChanged` par HEAD (ETag,
 * Last-Modified), puis lecture des archives (`allfiles.zip` et variantes) : fichiers texte UTF-8
 * **sans en-tête**, virgules et guillemets. Les colonnes suivent le lisez-moi public de la BDPP
 * (§16) et sont **configurables** (`config.columns`, à confirmer). Seuls les produits des
 * ingrédients de la liste de veille sont normalisés (forme de S01 : `M5ExternalDrugProduct`).
 *
 * Réconciliation mensuelle S01 / S02 (§12-2) : {@link reconcileDpd} (au moins 99 % de concordance
 * attendue ; chaque écart est rendu pour le rapport signé par QA). Licence : LGO.
 *
 * @packageDocumentation
 */
import { csvRecords, readZip } from '../../runner/formats.js';
import {
  ConnectorError,
  OGL_ATTRIBUTION,
  type ConnectorContext,
  type RawItem,
} from '../../runner/types.js';
import type { DpdProduct } from '../dpd_api/connector.js';
import { BaseConnector, configList, observe, type FetchedFile } from '../base.js';

/** Adresse par défaut de l'archive (§11.1). */
export const DPD_EXTRACT_URL =
  'https://www.canada.ca/content/dam/hc-sc/documents/services/drug-product-database/allfiles.zip';

/** Colonnes par défaut des fichiers de l'extrait (lisez-moi de la BDPP ; à confirmer). */
export const DPD_EXTRACT_COLUMNS = {
  'drug.txt': [
    'DRUG_CODE',
    'PRODUCT_CATEGORIZATION',
    'CLASS',
    'DRUG_IDENTIFICATION_NUMBER',
    'BRAND_NAME',
    'DESCRIPTOR',
    'PEDIATRIC_FLAG',
    'ACCESSION_NUMBER',
    'NUMBER_OF_AIS',
    'LAST_UPDATE_DATE',
    'AI_GROUP_NO',
  ],
  'status.txt': ['DRUG_CODE', 'CURRENT_STATUS_FLAG', 'STATUS', 'HISTORY_DATE'],
  'ingred.txt': [
    'DRUG_CODE',
    'ACTIVE_INGREDIENT_CODE',
    'INGREDIENT',
    'INGREDIENT_SUPPLIED_IND',
    'STRENGTH',
    'STRENGTH_UNIT',
  ],
  'comp.txt': ['DRUG_CODE', 'MFR_CODE', 'COMPANY_CODE', 'COMPANY_NAME'],
} as const;

type Tables = Record<keyof typeof DPD_EXTRACT_COLUMNS, Record<string, string>[]>;

interface ExtractRaw {
  tables: Tables;
  ingredients: string[];
}

/** Écart de réconciliation. */
export interface DpdGap {
  drugCode: number;
  field: 'missing_in_extract' | 'missing_in_api' | keyof DpdProduct;
  api?: unknown;
  extract?: unknown;
}

/** Réconciliation S01 / S02 sur la liste de veille. */
export function reconcileDpd(api: DpdProduct[], extract: DpdProduct[]) {
  const byCode = new Map(extract.map((p) => [p.drugCode, p]));
  const gaps: DpdGap[] = [];
  let compared = 0;
  let matched = 0;
  for (const a of api) {
    const e = byCode.get(a.drugCode);
    compared += 1;
    if (!e) {
      gaps.push({ drugCode: a.drugCode, field: 'missing_in_extract' });
      continue;
    }
    byCode.delete(a.drugCode);
    const diffs = (['din', 'brandName', 'companyName', 'status'] as const).filter(
      (f) => String(a[f] ?? '').toUpperCase() !== String(e[f] ?? '').toUpperCase(),
    );
    if (diffs.length === 0) matched += 1;
    for (const f of diffs) gaps.push({ drugCode: a.drugCode, field: f, api: a[f], extract: e[f] });
  }
  for (const e of byCode.values()) {
    compared += 1;
    gaps.push({ drugCode: e.drugCode, field: 'missing_in_api' });
  }
  const matchedPct = compared ? Math.round((matched / compared) * 10_000) / 100 : 100;
  return { compared, matched, matchedPct, gaps, ok: matchedPct >= 99 };
}

/** Connecteur S02. */
export class DpdExtractConnector extends BaseConnector<ExtractRaw, DpdProduct> {
  readonly key = 'dpd_extract';
  readonly version = '0.1.0';
  readonly defaultCron = '30 2 * * *';
  readonly licence = { id: 'OGL-Canada-2.0' as const, attribution: OGL_ATTRIBUTION };
  protected readonly search = { source: 'bdpp', sourceDetail: 'bdpp_extract' };

  protected urls(ctx: ConnectorContext) {
    return [String(ctx.config.url ?? DPD_EXTRACT_URL)];
  }

  /** HEAD : rien à charger si l'ETag ou Last-Modified n'a pas changé. */
  async hasChanged(ctx: ConnectorContext): Promise<boolean> {
    const known = ctx.config.lastEtag ?? ctx.config.lastModified;
    if (!known || !ctx.http.head) return true;
    const h = await ctx.http.head(this.urls(ctx)[0] as string);
    const now = h.headers.etag ?? h.headers['last-modified'];
    return !now || now !== known;
  }

  protected parse(file: FetchedFile, ctx?: ConnectorContext): ExtractRaw {
    const zip = readZip(file.body);
    const cols = (ctx?.config.columns ?? {}) as Partial<Record<string, string[]>>;
    const tables = {} as Tables;
    for (const [name, def] of Object.entries(DPD_EXTRACT_COLUMNS)) {
      const entry = [...zip.keys()].find((k) => k.toLowerCase().endsWith(name));
      if (!entry) throw new ConnectorError('format_changed', `extrait BDPP : ${name} absent`);
      tables[name as keyof Tables] = csvRecords(
        new TextDecoder().decode(zip.get(entry)),
        cols[name] ?? def,
        name,
      );
    }
    return { tables, ingredients: configList(ctx, 'ingredients').map((i) => i.toLowerCase()) };
  }

  normalize(item: RawItem<ExtractRaw>) {
    const { tables, ingredients } = item.payload;
    const ingr = new Map<string, { name: string; strength: string; unit: string }[]>();
    for (const r of tables['ingred.txt']) {
      const list = ingr.get(r.DRUG_CODE as string) ?? [];
      list.push({
        name: r.INGREDIENT ?? '',
        strength: r.STRENGTH ?? '',
        unit: r.STRENGTH_UNIT ?? '',
      });
      ingr.set(r.DRUG_CODE as string, list);
    }
    const status = new Map<string, Record<string, string>>();
    for (const r of tables['status.txt']) {
      if (r.CURRENT_STATUS_FLAG === 'Y' || !status.has(r.DRUG_CODE as string)) {
        status.set(r.DRUG_CODE as string, r);
      }
    }
    const company = new Map(
      tables['comp.txt'].map((r) => [r.DRUG_CODE as string, r.COMPANY_NAME ?? '']),
    );
    return tables['drug.txt']
      .filter((d) =>
        (ingr.get(d.DRUG_CODE as string) ?? []).some((i) =>
          ingredients.some((w) => i.name.toLowerCase().includes(w)),
        ),
      )
      .map((d) => {
        const code = d.DRUG_CODE as string;
        const s = status.get(code);
        const n: DpdProduct = {
          drugCode: Number(code),
          din: d.DRUG_IDENTIFICATION_NUMBER || null,
          brandName: d.BRAND_NAME ?? '',
          companyName: company.get(code) ?? '',
          status: s?.STATUS ?? 'Unknown',
          statusDate: s?.HISTORY_DATE || null,
          lastUpdateDate: d.LAST_UPDATE_DATE || null,
          ingredients: ingr.get(code) ?? [],
        };
        return observe('externalProducts', code, n);
      });
  }

  protected override query(ctx: ConnectorContext) {
    return `extrait BDPP (${configList(ctx, 'ingredients').join(', ')})`;
  }
}
