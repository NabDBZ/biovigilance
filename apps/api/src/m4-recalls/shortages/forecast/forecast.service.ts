/**
 * Service de prévision des pénuries (lot M4-12) : rassemble les données importées d'un DIN
 * (stock disponible, ventes, prévisions du concédant et de la demande, commandes en souffrance),
 * calcule la couverture ({@link computeCoverage}) et enregistre un signal dans l'horizon
 * (`M4ShortageSignal`) — confirmé ensuite par les affaires réglementaires (`POST /shortages`).
 * Appelé chaque jour par le travailleur (`apps/worker/src/m4/shortage-forecast`).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  audit,
  m4Ref,
  newId,
  nowIso,
  sha256Hex,
  write,
  type M4Platform,
} from '../../common/platform.js';
import type { ShortageSignalRow } from '../../store/model.js';
import type { M4Store } from '../../store/store.js';
import { addWeeks, computeCoverage, type ForecastResult } from './forecast.js';

const EXCLUDED_LOCATIONS = new Set(['quarantine', 'returns', 'pending_destruction', 'in_transit']);

/** Lundi (UTC) de la semaine d'une date. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

/** Service de prévision. */
export class ShortageForecastService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  /** Calcule la couverture d'un DIN à la date `today`. */
  async coverage(productPresentationId: UUID, today: string): Promise<ForecastResult> {
    const weekStart = mondayOf(today);
    const since = addWeeks(weekStart, -13);
    const lots = await this.store.find('m4Lot', { productPresentationId });
    let available = 0;
    let sales = 0;
    for (const lot of lots) {
      for (const m of await this.store.find('m4StockMovement', { lotId: lot.id })) {
        if (!EXCLUDED_LOCATIONS.has(m.location)) available += m.qtyUnits;
        const day = m.occurredAt.slice(0, 10);
        if (m.type === 'sale' && !m.isSample && day >= since && day < weekStart)
          sales += -m.qtyUnits;
      }
    }
    const demandByWeek: Record<string, number> = {};
    for (const f of await this.store.find('m4DemandForecast', { productPresentationId })) {
      demandByWeek[f.weekStart] = f.qtyUnits;
    }
    const receiptsByWeek: Record<string, number> = {};
    for (const s of await this.store.find('m4SupplyForecast', { productPresentationId })) {
      if (!['planned', 'confirmed', 'shipped'].includes(s.status)) continue;
      const w = mondayOf(s.expectedReceiptWeek);
      receiptsByWeek[w] = (receiptsByWeek[w] ?? 0) + s.qtyUnits;
    }
    const backordered = (await this.store.find('m4Backorder', { productPresentationId })).reduce(
      (n, b) => n + b.qtyUnitsBackordered,
      0,
    );
    return computeCoverage({
      weekStart,
      available: Math.max(0, available),
      sales13Weeks: sales,
      demandByWeek,
      receiptsByWeek,
      backordered,
    });
  }

  /** Calcule et enregistre un signal si la rupture est dans l'horizon. */
  async run(ctx: RequestContext, productPresentationId: UUID, today: string) {
    const result = await this.coverage(productPresentationId, today);
    if (!result.signal) return { result, signal: undefined };
    const signal = await write(this.p, ctx, null, undefined, async (tctx) => {
      const row: ShortageSignalRow = {
        id: newId(this.p.clock),
        productPresentationId,
        computedAt: nowIso(this.p.clock),
        source: 'forecast',
        weeksOfCover: result.weeksOfCover.toFixed(2),
        projectedStockoutDate: result.projectedStockoutDate,
        inputsHash: sha256Hex(JSON.stringify(result.projection)),
      };
      await this.store.insert(tctx, 'm4ShortageSignal', row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m4Ref('shortage', row.id),
        after: {
          signal: row.id,
          weeksOfCover: row.weeksOfCover,
          stockout: row.projectedStockoutDate,
        },
      });
      return row;
    });
    return { result, signal };
  }

  /** `GET /shortage-signals`. */
  async signals(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm4.shortage.read');
    return (await this.store.find('m4ShortageSignal')).map((s) => ({
      ...s,
      source: s.source as 'forecast',
      weeksOfCover: Number(s.weeksOfCover),
    }));
  }
}
