/**
 * Connecteur `shortages` (S10, Pénuries de produits de santé Canada ; lot M5-17) : connexion
 * (`login` → jeton `auth-token`), recherche par DIN et par terme de la liste de veille, détail
 * `shortages/{id}` ou `discontinuances/{id}`. **URL de base configurable** (`config.baseUrl`) :
 * la nouvelle API (18 janv. 2026) et son schéma sont **à confirmer** (QO-1) ; la documentation
 * publique de 2018 sert de forme par défaut.
 *
 * - Jeton renouvelé sur `401` (une fois par requête) ; compte de service lu par `ctx.secret`
 *   (`M5_S10_USERNAME`, `M5_S10_PASSWORD`, via `@biovigil/config`), jamais journalisé.
 * - Débit : au plus `config.maxRequestsPerHour` (défaut 900) requêtes par exécution ; `429` lève
 *   une erreur réseau (le moteur réessaie avec recul : 30 s, 2 min, 10 min).
 *
 * Sortie : `M5ShortageReport` (alertes `shortage`, `discontinuance`, événement
 * `regwatch.shortage.detected` côté API). Conditions d'utilisation **à confirmer**.
 *
 * @packageDocumentation
 */
import { isoDay } from '../../runner/formats.js';
import { sha256 } from '../../runner/runner.js';
import {
  ConnectorError,
  type ConnectorContext,
  type HttpResponse,
  type RawItem,
} from '../../runner/types.js';
import { BaseConnector, configList, observe, type FetchedFile } from '../base.js';

/** Base par défaut (API publique de 2018 ; à confirmer). */
export const SHORTAGES_DEFAULT_BASE = 'https://www.drugshortagescanada.ca/api/v1';

/** Rapport normalisé. */
export interface ShortageNorm {
  reportId: string;
  kind: 'shortage' | 'discontinuance';
  din: string | null;
  brandName: string | null;
  companyName: string | null;
  ingredients: string | null;
  status: string;
  reason: string | null;
  anticipatedStart: string | null;
  actualStart: string | null;
  estimatedEnd: string | null;
  discontinuationDate: string | null;
  updatedAt: string | null;
}

const json = (r: HttpResponse) => {
  try {
    return JSON.parse(new TextDecoder().decode(r.body)) as unknown;
  } catch {
    throw new ConnectorError('parse_error', 'pénuries : JSON invalide');
  }
};

/** Normalise une fiche de l'API (forme de 2018). */
export function normalizeShortage(o: Record<string, unknown>): ShortageNorm {
  if (!('id' in o) || !('status' in o)) {
    throw new ConnectorError('format_changed', 'pénuries : champs id/status absents');
  }
  const s = (k: string) =>
    o[k] === undefined || o[k] === null || o[k] === '' ? null : String(o[k]);
  const kind =
    o.type === 'discontinuance' || 'discontinuation_date' in o ? 'discontinuance' : 'shortage';
  return {
    reportId: String(o.id),
    kind,
    din: s('din'),
    brandName: s('en_drug_brand_name') ?? s('brand_name'),
    companyName: s('company_name'),
    ingredients: s('en_ingredients') ?? s('ingredients'),
    status: String(o.status),
    reason: s('shortage_reason') ?? s('reason'),
    anticipatedStart: isoDay(s('anticipated_start_date')),
    actualStart: isoDay(s('actual_start_date')),
    estimatedEnd: isoDay(s('estimated_end_date')),
    discontinuationDate: isoDay(s('discontinuation_date')),
    updatedAt: isoDay(s('updated_date')),
  };
}

/** Connecteur S10. */
export class ShortagesConnector extends BaseConnector<ShortageNorm[], ShortageNorm> {
  readonly key = 'shortages';
  readonly version = '0.1.0';
  readonly defaultCron = '0 */6 * * *';
  readonly licence = { id: 'unknown' as const };
  protected readonly search = { source: 'shortages', sourceDetail: 'shortages' };
  private token?: string;
  private requests = 0;

  private base(ctx: ConnectorContext) {
    return String(ctx.config.baseUrl ?? SHORTAGES_DEFAULT_BASE).replace(/\/$/, '');
  }

  protected urls(ctx: ConnectorContext) {
    return [`${this.base(ctx)}/search`];
  }

  private budget(ctx: ConnectorContext) {
    this.requests += 1;
    if (this.requests > Number(ctx.config.maxRequestsPerHour ?? 900)) {
      throw new ConnectorError('http_error', 'pénuries : limite de débit de la source atteinte');
    }
  }

  private async login(ctx: ConnectorContext): Promise<string> {
    if (!ctx.http.post)
      throw new ConnectorError('network_disabled', 'pénuries : POST indisponible');
    const email = ctx.secret?.('M5_S10_USERNAME');
    const password = ctx.secret?.('M5_S10_PASSWORD');
    if (!email || !password)
      throw new ConnectorError('network_disabled', 'pénuries : compte de service absent');
    this.budget(ctx);
    const r = await ctx.http.post(`${this.base(ctx)}/login`, { email, password });
    if (r.status !== 200)
      throw new ConnectorError('http_error', `pénuries : connexion ${r.status}`);
    const token = r.headers['auth-token'] ?? (json(r) as { token?: string }).token;
    if (!token) throw new ConnectorError('format_changed', 'pénuries : jeton absent');
    return token;
  }

  /** GET authentifié : jeton renouvelé une fois sur 401 ; 429 → erreur (reprise par le moteur). */
  private async call(ctx: ConnectorContext, url: string): Promise<HttpResponse> {
    this.token ??= await this.login(ctx);
    for (let attempt = 0; attempt < 2; attempt++) {
      this.budget(ctx);
      const r = await ctx.http.get(url, { headers: { 'auth-token': this.token } });
      if (r.status === 401 && attempt === 0) {
        this.token = await this.login(ctx);
        continue;
      }
      if (r.status === 429) throw new ConnectorError('http_error', 'pénuries : 429 (débit)');
      if (r.status !== 200) throw new ConnectorError('http_error', `pénuries ${r.status}`);
      return r;
    }
    throw new ConnectorError('http_error', 'pénuries : 401 après renouvellement du jeton');
  }

  override async *fetch(ctx: ConnectorContext): AsyncIterable<RawItem<ShortageNorm[]>> {
    this.token = undefined;
    this.requests = 0;
    const terms = [
      ...configList(ctx, 'dins').map((d) => `din=${encodeURIComponent(d)}`),
      ...configList(ctx, 'terms').map((t) => `term=${encodeURIComponent(t)}`),
    ];
    const reports = new Map<string, ShortageNorm>();
    const bodies: string[] = [];
    for (const q of terms) {
      const r = await this.call(ctx, `${this.base(ctx)}/search?${q}`);
      bodies.push(new TextDecoder().decode(r.body));
      const data = json(r) as { data?: Record<string, unknown>[] } | Record<string, unknown>[];
      const rows = Array.isArray(data) ? data : (data.data ?? []);
      for (const row of rows) {
        const n = normalizeShortage(row);
        const detail = await this.call(
          ctx,
          `${this.base(ctx)}/${n.kind === 'shortage' ? 'shortages' : 'discontinuances'}/${encodeURIComponent(n.reportId)}`,
        );
        bodies.push(new TextDecoder().decode(detail.body));
        reports.set(n.reportId, normalizeShortage({ ...row, ...(json(detail) as object) }));
      }
    }
    const body = new TextEncoder().encode(bodies.join('\n'));
    const stored = await ctx.storeRaw('shortages-search.json', body, 'application/json');
    yield {
      externalId: 'shortages-search',
      fetchedAt: new Date(),
      payload: [...reports.values()],
      objectKey: stored.objectKey,
      sha256: stored.sha256 || sha256(body),
    };
  }

  /** Mode dégradé : export JSON (tableau de fiches). */
  protected parse(file: FetchedFile): ShortageNorm[] {
    const data = JSON.parse(new TextDecoder().decode(file.body)) as unknown;
    if (!Array.isArray(data))
      throw new ConnectorError('format_changed', 'pénuries : tableau attendu');
    return (data as Record<string, unknown>[]).map(normalizeShortage);
  }

  normalize(item: RawItem<ShortageNorm[]>) {
    return item.payload.map((n) => observe('shortages', n.reportId, n));
  }

  protected override query(ctx: ConnectorContext) {
    return `search : ${[...configList(ctx, 'dins'), ...configList(ctx, 'terms')].join(', ')}`;
  }
}
