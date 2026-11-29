/**
 * Registres RSD (lot M4-16 ; RSD art. 75 à 84, 86 à 90 ; REQ-M4-054) : vues vérifiables « en tout
 * temps » par période et par installation, exportées en CSV (horodatage et SHA-256 en pied,
 * trace d'audit `export`, événement `supply.register.exported`). Aucune PII (identifiants
 * seulement).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m4RegisterQuerySchema, supplyRegisterExported } from '@biovigil/contracts/m4';
import {
  audit,
  m4Fail,
  m4Ref,
  nowIso,
  parseM4Input,
  publish,
  sha256Hex,
  write,
  type M4Platform,
} from '../../common/platform.js';
import type { M4Store } from '../../store/store.js';

/** Types de mouvements de chaque registre de mouvements. */
const MOVEMENT_REGISTERS: Record<string, string[]> = {
  receipts: ['receipt', 'import'],
  sales: ['sale', 'sample', 'export', 'return_out'],
  orders: ['sale'],
  shipments: ['transfer_out', 'transfer_in', 'sale', 'export'],
  explained_losses: ['loss_explained'],
  returns: ['return_in', 'return_out'],
};

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Service des registres RSD. */
export class RsdRegisterService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  /** Lignes d'un registre (en-tête compris). */
  async rows(
    kind: string,
    from: string,
    to: string,
    facilityLicenceId?: UUID,
  ): Promise<string[][]> {
    const inPeriod = (at: string) => at.slice(0, 10) >= from && at.slice(0, 10) <= to;
    if (kind === 'destructions') {
      const out = [
        ['destruction', 'performed_at', 'method', 'lot_id', 'qty_units', 'qty_base_mg', 'origin'],
      ];
      for (const d of await this.store.find('m4Destruction', { status: 'recorded' })) {
        if (!d.performedAt || !inPeriod(d.performedAt)) continue;
        if (facilityLicenceId && d.facilityLicenceId !== facilityLicenceId) continue;
        for (const l of await this.store.find('m4DestructionLine', { destructionId: d.id })) {
          out.push([
            d.number,
            d.performedAt,
            d.method,
            l.lotId,
            String(l.qtyUnits),
            l.qtyBase ?? '',
            l.origin,
          ]);
        }
      }
      return out;
    }
    if (kind === 'storage') {
      const out = [['snapshot', 'as_of', 'physical', 'lot_id', 'location', 'qty_physical']];
      for (const s of await this.store.find('m4InventorySnapshot')) {
        if (!inPeriod(s.asOf) || (facilityLicenceId && s.facilityLicenceId !== facilityLicenceId))
          continue;
        for (const l of await this.store.find('m4InventoryLine', { snapshotId: s.id })) {
          out.push([
            s.id,
            s.asOf,
            String(s.isPhysicalCount),
            l.lotId,
            l.location,
            String(l.qtyPhysical ?? ''),
          ]);
        }
      }
      return out;
    }
    const types = MOVEMENT_REGISTERS[kind];
    if (!types) m4Fail('M4_MISSING_FIELD', { field: 'kind', kind });
    const out = [
      [
        'erp_movement_id',
        'type',
        'occurred_at',
        'lot_id',
        'qty_units',
        'qty_base_mg',
        'customer_id',
        'written_order_ref',
        'written_order_date',
      ],
    ];
    const rows = (await this.store.find('m4StockMovement'))
      .filter((m) => types.includes(m.type) && inPeriod(m.occurredAt))
      .filter((m) => !facilityLicenceId || m.facilityLicenceId === facilityLicenceId)
      .filter((m) => kind !== 'orders' || m.writtenOrderRef)
      .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
    for (const m of rows) {
      out.push([
        m.erpMovementId,
        m.type,
        m.occurredAt,
        m.lotId,
        String(m.qtyUnits),
        m.qtyBase ?? '',
        m.customerId ?? '',
        m.writtenOrderRef ?? '',
        m.writtenOrderDate ?? '',
      ]);
    }
    return out;
  }

  /** `GET /rsd/registers/{kind}` : export CSV audité (art. 86 : vérifiable en tout temps). */
  async export(ctx: RequestContext, kind: string, rawQuery: unknown) {
    const q = parseM4Input(m4RegisterQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm4.rsd_register.export');
    const rows = await this.rows(kind, q.from, q.to, q.facilityLicenceId as UUID | undefined);
    const body = rows.map((r) => r.map(csvCell).join(',')).join('\n');
    const generatedAt = nowIso(this.p.clock);
    const hash = sha256Hex(body);
    const csv = `${body}\n# genere_le=${generatedAt} sha256=${hash}\n`;
    await write(this.p, ctx, null, undefined, async (tctx) => {
      await audit(this.p, tctx, {
        action: 'export',
        entity: m4Ref(
          'rsd_register',
          q.facilityLicenceId ?? this.p.options.defaultFacilityLicenceId,
        ),
        after: { kind, from: q.from, to: q.to, rows: rows.length - 1, sha256: hash },
      });
      await publish(this.p, tctx, supplyRegisterExported, {
        registerKind: kind as 'receipts',
        ...(q.facilityLicenceId ? { facilityLicenceId: q.facilityLicenceId } : {}),
        from: q.from,
        to: q.to,
        occurredAt: generatedAt,
        actorId: tctx.actor.id,
      });
    });
    return { csv, sha256: hash, rows: rows.length - 1 };
  }
}
