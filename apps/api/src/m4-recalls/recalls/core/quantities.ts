/**
 * Quantités d'un lot à la décision de rappel (FRM-0356 sect. 4 ; REQ-M4-001) calculées depuis les
 * mouvements importés (`m4_stock_movement`) : fabriquées ou importées, distribuées au Canada
 * (ventes et échantillons), exportées, en possession de Biomed, dates de distribution.
 *
 * @packageDocumentation
 */
import type { TxRequestContext, UUID } from '@biovigil/contracts';
import type { M4Store } from '../../store/store.js';

/** Quantités d'un lot. */
export interface LotQuantities {
  productPresentationId: UUID | undefined;
  manufacturedOrImported: number;
  distributedCa: number;
  exported: number;
  onHand: number;
  firstShip: string | null;
  lastShip: string | null;
}

const OUTBOUND_CA = new Set(['sale', 'sample']);

/** Quantités du lot `lotId` à l'instant `asOf` (mouvements antérieurs ou égaux). */
export async function lotQuantities(
  store: M4Store,
  tctx: TxRequestContext | undefined,
  lotId: UUID,
  asOf: string,
): Promise<LotQuantities> {
  const lot = await store.get('m4Lot', lotId, tctx);
  const movements = (await store.find('m4StockMovement', { lotId }, tctx)).filter(
    (m) => Date.parse(m.occurredAt) <= Date.parse(asOf),
  );
  let received = 0;
  let distributedCa = 0;
  let exported = 0;
  let onHand = 0;
  const ships: string[] = [];
  for (const m of movements) {
    onHand += m.qtyUnits;
    if (m.type === 'receipt' || m.type === 'import') received += m.qtyUnits;
    if (OUTBOUND_CA.has(m.type) && m.qtyUnits < 0) {
      distributedCa += -m.qtyUnits;
      ships.push(m.occurredAt.slice(0, 10));
    }
    // Correction d'une vente (mouvement inverse) : retranchée des quantités distribuées.
    if (OUTBOUND_CA.has(m.type) && m.qtyUnits > 0) distributedCa -= m.qtyUnits;
    if (m.type === 'export' && m.qtyUnits < 0) exported += -m.qtyUnits;
  }
  ships.sort();
  return {
    productPresentationId: lot?.productPresentationId,
    manufacturedOrImported: lot?.qtyManufacturedOrImported ?? received,
    distributedCa: Math.max(0, distributedCa),
    exported,
    onHand: Math.max(0, onHand),
    firstShip: ships[0] ?? null,
    lastShip: ships.at(-1) ?? null,
  };
}
