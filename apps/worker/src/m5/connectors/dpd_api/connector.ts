/**
 * Connecteur `dpd_api` (S01, API de la BDPP ; lot M5-10, §11.3) : pour chaque ingrédient de la
 * liste de veille, `activeingredient/?ingredientname=` donne les `drug_code` ; puis `drugproduct`
 * et `status` par `id`. Sortie : `M5ExternalDrugProduct` (l'API applique `M5ExternalChange`).
 * Licence : LGO (attribution exigée, REQ-M5-024).
 *
 * @packageDocumentation
 */
import { contentHash, diffFields, sha256 } from '../../runner/runner.js';
import {
  ConnectorError,
  OGL_ATTRIBUTION,
  type ConnectorContext,
  type Observation,
  type RawItem,
  type RunSummary,
  type SourceConnector,
} from '../../runner/types.js';

/** Produit BDPP normalisé. */
export interface DpdProduct {
  drugCode: number;
  din: string | null;
  brandName: string;
  companyName: string;
  status: string;
  statusDate: string | null;
  lastUpdateDate: string | null;
  ingredients: { name: string; strength: string; unit: string }[];
}

interface DpdRaw {
  product: Record<string, unknown>;
  status: Record<string, unknown> | undefined;
  ingredients: Record<string, unknown>[];
}

const DEFAULT_BASE = 'https://health-products.canada.ca/api/drug';

function json<T>(body: Uint8Array, what: string): T {
  try {
    return JSON.parse(new TextDecoder().decode(body)) as T;
  } catch {
    throw new ConnectorError('parse_error', `${what} : JSON invalide`);
  }
}

function req(o: Record<string, unknown>, k: string): unknown {
  if (!(k in o)) throw new ConnectorError('format_changed', `champ absent : ${k}`);
  return o[k];
}

/** Connecteur S01. */
export class DpdApiConnector implements SourceConnector<DpdRaw, DpdProduct> {
  readonly key = 'dpd_api';
  readonly version = '0.1.0';
  readonly defaultCron = '0 2 * * *';
  readonly licence = { id: 'OGL-Canada-2.0' as const, attribution: OGL_ATTRIBUTION };

  private base(ctx: ConnectorContext): string {
    return String(ctx.config.baseUrl ?? DEFAULT_BASE).replace(/\/$/, '');
  }

  async healthcheck(ctx: ConnectorContext) {
    const r = await ctx.http.get(`${this.base(ctx)}/status/?lang=en&type=json&id=1`);
    return { ok: r.status === 200 };
  }

  async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<DpdRaw>> {
    const base = this.base(ctx);
    const ingredients = (ctx.config.ingredients as string[] | undefined) ?? [];
    const codes = new Map<number, Record<string, unknown>[]>();
    for (const ing of ingredients) {
      const r = await ctx.http.get(
        `${base}/activeingredient/?lang=en&type=json&ingredientname=${encodeURIComponent(ing)}`,
      );
      if (r.status !== 200) throw new ConnectorError('http_error', `activeingredient ${r.status}`);
      await ctx.storeRaw(`activeingredient-${ing}.json`, r.body, 'application/json');
      for (const row of json<Record<string, unknown>[]>(r.body, 'activeingredient')) {
        const code = Number(req(row, 'drug_code'));
        codes.set(code, [...(codes.get(code) ?? []), row]);
      }
    }
    for (const [code, ingr] of [...codes.entries()].sort(([a], [b]) => a - b)) {
      const p = await ctx.http.get(`${base}/drugproduct/?lang=en&type=json&id=${code}`);
      const s = await ctx.http.get(`${base}/status/?lang=en&type=json&id=${code}`);
      if (p.status !== 200 || s.status !== 200)
        throw new ConnectorError('http_error', `drugproduct ${code}`);
      const body = new TextEncoder().encode(
        `${new TextDecoder().decode(p.body)}\n${new TextDecoder().decode(s.body)}`,
      );
      const stored = await ctx.storeRaw(`drug-${code}.json`, body, 'application/json');
      const product = json<Record<string, unknown> | Record<string, unknown>[]>(
        p.body,
        'drugproduct',
      );
      const status = json<Record<string, unknown> | Record<string, unknown>[]>(s.body, 'status');
      yield {
        externalId: String(code),
        fetchedAt: new Date(),
        payload: {
          product: Array.isArray(product) ? (product[0] ?? {}) : product,
          status: Array.isArray(status) ? status[0] : status,
          ingredients: ingr,
        },
        objectKey: stored.objectKey,
        sha256: stored.sha256 || sha256(body),
      };
    }
  }

  normalize(item: RawItem<DpdRaw>): Observation<DpdProduct>[] {
    const p = item.payload.product;
    const s = item.payload.status ?? {};
    const n: DpdProduct = {
      drugCode: Number(req(p, 'drug_code')),
      din: (req(p, 'drug_identification_number') as string | null) ?? null,
      brandName: String(req(p, 'brand_name')),
      companyName: String(req(p, 'company_name')),
      status: String(s.status ?? 'Unknown'),
      statusDate: (s.history_date as string | undefined) ?? null,
      lastUpdateDate: (p.last_update_date as string | undefined) ?? null,
      ingredients: item.payload.ingredients.map((i) => ({
        name: String(i.ingredient_name ?? ''),
        strength: String(i.strength ?? ''),
        unit: String(i.strength_unit ?? ''),
      })),
    };
    return [
      {
        table: 'externalProducts',
        key: String(n.drugCode),
        normalized: n,
        contentHash: contentHash(n),
      },
    ];
  }

  diff(prev: DpdProduct | undefined, next: DpdProduct) {
    return diffFields(
      prev as unknown as Record<string, unknown> | undefined,
      next as unknown as Record<string, unknown>,
    );
  }

  toSearchRecord(ctx: ConnectorContext, summary: RunSummary) {
    const ingredients = (ctx.config.ingredients as string[] | undefined) ?? [];
    return {
      source: 'bdpp',
      sourceDetail: 'bdpp_api',
      query: `activeingredient: ${ingredients.join(', ')}`,
      endpointUrl: `${this.base(ctx)}/activeingredient/`,
      resultsCount: summary.itemsFetched,
      resultSummary: `${summary.itemsFetched} produits ; ${summary.itemsNew} nouveaux ; ${summary.itemsChanged} modifiés`,
    };
  }
}
