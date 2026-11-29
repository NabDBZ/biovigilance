/**
 * Pipeline d'import des stocks, ventes, clients et prévisions (lot M4-04 ; M4 §11.3).
 *
 * - Dépôt JSON (`POST /imports`, compte de service ou utilisateur) ; un dépôt par fichier relevé
 *   par SFTP passe par le même service (travailleur `apps/worker/src/m4/imports`).
 * - Intégrité : SHA-256 du contenu canonique égal à celui du manifeste ; `sha256` unique
 *   (idempotence : un second dépôt identique rend le lot existant).
 * - Validation : schémas de colonnes, DIN connu, lot inconnu sans date d'expiration, doublon,
 *   date hors période, solde négatif par lot et emplacement → **rejet du lot en entier** ;
 *   avertissements : vente d'une substance désignée sans commande écrite (`W_MISSING_WRITTEN_ORDER`,
 *   REQ-M4-061), client d'un type non permis par l'art. 50.
 * - Acceptation : écriture des mouvements (immuables), des lots, des clients, des inventaires et
 *   des prévisions ; remplacement d'un lot (`supersedes`) ; surveillance de l'absence de vente ;
 *   `supply.import.batch_accepted`.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4ImportAcceptBodySchema,
  m4ImportCreateBodySchema,
  m4QtyBaseMg,
  parseM4ImportJsonl,
  supplyImportBatchAccepted,
  supplyImportBatchReceived,
  type M4ImportIssue,
} from '@biovigil/contracts/m4';
import {
  audit,
  canonicalJson,
  iso,
  m4Fail,
  m4Ref,
  newId,
  nowIso,
  parseM4Input,
  publish,
  sha256Hex,
  write,
  type M4Platform,
} from '../common/platform.js';
import type { ShortageService } from '../shortages/core/shortage.service.js';
import type { ImportBatchRow, ImportErrorRow, StockMovementRow } from '../store/model.js';
import { mustGet, type M4Store } from '../store/store.js';

const ref = (id: UUID) => m4Ref('import_batch', id);

/** Types de clients permis pour la vente d'une substance désignée (RSD art. 50). */
const RSD_PERMITTED = new Set([
  'licensed_dealer',
  'pharmacy',
  'practitioner',
  'hospital',
  'exempted_person',
  'minister',
  'public_lab',
  'wholesaler',
]);

/** Instant ISO d'une date ou d'un horodatage du manifeste. */
const instant = (v: string) => (v.length === 10 ? `${v}T00:00:00.000Z` : iso(v));

/** Référentiel des présentations (DIN) lu par l'API de M0. */
export interface M4PresentationLookup {
  presentationIdByDin(din: string): Promise<UUID | undefined>;
}

/** Service d'import. */
export class ImportService {
  /** Référentiel des DIN (injecté ; absent : tout DIN est inconnu, rejet prudent). */
  presentations: M4PresentationLookup | undefined;

  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly shortages: ShortageService,
  ) {}

  private view(b: ImportBatchRow) {
    return {
      ...b,
      source: b.source as 'erp_api',
      kind: b.kind as 'sales',
      status: b.status as 'accepted',
    };
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.import.read');
    return this.view(await mustGet(this.store, 'm4ImportBatch', id));
  }

  async list(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm4.import.read');
    return (await this.store.find('m4ImportBatch')).map((b) => this.view(b));
  }

  async errors(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.import.read');
    return (await this.store.find('m4ImportError', { batchId: id })).map((e) => ({
      ...e,
      severity: e.severity as 'blocking',
    }));
  }

  /** Contrôles de référence (DIN, lots, doublons, période, soldes, commandes écrites). */
  private async check(
    kind: string,
    rows: { rowNumber: number; data: Record<string, unknown> }[],
    period: { start: string; end: string },
  ): Promise<M4ImportIssue[]> {
    const issues: M4ImportIssue[] = [];
    const add = (rowNumber: number, field: string | null, code: string, message: string) =>
      issues.push({
        rowNumber,
        field,
        code: code as M4ImportIssue['code'],
        severity: code.startsWith('W_') ? 'warning' : 'blocking',
        message,
      });
    const seen = new Set<string>();
    const balance = new Map<string, number>();
    for (const { rowNumber, data } of rows) {
      const din = data.din as string | undefined;
      let pp: UUID | undefined;
      if (din) {
        pp = await this.presentations?.presentationIdByDin(din);
        if (!pp) add(rowNumber, 'din', 'E_UNKNOWN_DIN', 'DIN inconnu du référentiel');
      }
      if (kind !== 'stock_movements' || !pp) continue;
      const key = `${data.erp_movement_id as string}|${data.movement_type as string}`;
      if (seen.has(key)) add(rowNumber, 'erp_movement_id', 'E_DUPLICATE', 'mouvement en double');
      seen.add(key);
      const occurred = Date.parse(data.occurred_at as string);
      if (occurred < Date.parse(period.start) || occurred > Date.parse(period.end) + 86_400_000) {
        add(rowNumber, 'occurred_at', 'E_OUT_OF_PERIOD', 'date hors période');
      }
      const [lot] = await this.store.find('m4Lot', {
        productPresentationId: pp,
        lotNumber: data.lot_number as string,
      });
      if (!lot && !data.expiry_date) {
        add(
          rowNumber,
          'expiry_date',
          'E_UNKNOWN_LOT_NO_EXPIRY',
          'lot inconnu sans date d’expiration',
        );
      }
      const loc = (data.location_from as string | undefined) ?? 'available';
      const lotKey = `${pp}|${data.lot_number as string}|${loc}`;
      if (!balance.has(lotKey)) {
        let b = 0;
        if (lot) {
          for (const m of await this.store.find('m4StockMovement', { lotId: lot.id })) {
            if (m.location === loc) b += m.qtyUnits;
          }
        }
        balance.set(lotKey, b);
      }
      const after = (balance.get(lotKey) ?? 0) + (data.qty_units as number);
      balance.set(lotKey, after);
      if (after < 0)
        add(rowNumber, 'qty_units', 'E_NEGATIVE_BALANCE', 'solde négatif par lot et emplacement');
      const designated = await this.p.products?.designatedSubstanceOf(pp);
      if (designated && data.movement_type === 'sale' && !data.written_order_ref) {
        add(
          rowNumber,
          'written_order_ref',
          'W_MISSING_WRITTEN_ORDER',
          'vente d’une substance désignée sans commande écrite',
        );
      }
      if (designated && data.movement_type === 'sale' && data.customer_external_id) {
        const [c] = await this.store.find('m4Customer', {
          externalId: data.customer_external_id as string,
        });
        if (c && !RSD_PERMITTED.has(c.type)) {
          add(
            rowNumber,
            'customer_external_id',
            'W_CUSTOMER_TYPE_NOT_PERMITTED',
            'client non permis (art. 50)',
          );
        }
      }
    }
    return issues;
  }

  /** `POST /imports` : dépôt, intégrité, validation ; le lot est `validating` ou `rejected`. */
  async create(
    ctx: RequestContext,
    raw: unknown,
    source: 'erp_api' | 'sftp_file' | 'manual_upload' = 'erp_api',
  ) {
    const b = parseM4Input(m4ImportCreateBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.import.upload');
    const [existing] = await this.store.find('m4ImportBatch', { sha256: b.sha256 });
    if (existing) return this.view(existing);
    const issues: M4ImportIssue[] = [];
    if (sha256Hex(canonicalJson(b.rows)) !== b.sha256) {
      issues.push({
        rowNumber: 0,
        field: null,
        code: 'E_HASH_MISMATCH',
        severity: 'blocking',
        message: 'hachage incohérent',
      });
    }
    const parsed = parseM4ImportJsonl(b.kind, b.rows.map((r) => JSON.stringify(r)).join('\n'));
    issues.push(...parsed.issues);
    const period = { start: instant(b.periodStart), end: instant(b.periodEnd) };
    issues.push(
      ...(await this.check(
        b.kind,
        parsed.rows.map((r) => ({
          rowNumber: r.rowNumber,
          data: r.data as Record<string, unknown>,
        })),
        period,
      )),
    );
    const blocking = issues.filter((i) => i.severity === 'blocking').length;
    const row = await write(this.p, ctx, null, undefined, async (tctx) => {
      const batch: ImportBatchRow = {
        id: newId(this.p.clock),
        kind: b.kind,
        source,
        schemaVersion: b.schemaVersion,
        fileRef: null,
        sha256: b.sha256,
        periodStart: period.start,
        periodEnd: period.end,
        periodClosed: b.periodClosed,
        facilityLicenceId: b.facilityLicenceNumber ? this.p.options.defaultFacilityLicenceId : null,
        rowCount: b.rows.length,
        errorCount: blocking,
        warningCount: issues.length - blocking,
        status: blocking > 0 ? 'rejected' : 'validating',
        submittedById: tctx.actor.id,
        acceptedById: null,
        acceptedAt: null,
        supersedesId: (b.supersedes as UUID | undefined) ?? null,
        receivedAt: nowIso(this.p.clock),
      };
      await this.store.insert(tctx, 'm4ImportBatch', batch);
      for (const i of issues) {
        const e: ImportErrorRow = {
          id: newId(this.p.clock),
          batchId: batch.id,
          ...i,
          field: i.field,
        };
        await this.store.insert(tctx, 'm4ImportError', e);
      }
      await audit(this.p, tctx, {
        action: 'import',
        entity: ref(batch.id),
        after: { kind: batch.kind, rows: batch.rowCount, status: batch.status, errors: blocking },
      });
      await publish(this.p, tctx, supplyImportBatchReceived, {
        batchId: batch.id,
        kind: batch.kind as 'sales',
        occurredAt: batch.receivedAt,
        actorId: tctx.actor.id,
      });
      return batch;
    });
    // Lignes gardées en mémoire du processus jusqu'à l'acceptation (fichier WORM en production).
    this.pending.set(row.id, b.rows);
    return this.view(row);
  }

  /** Lignes validées en attente d'acceptation (le fichier source est l'objet WORM `fileRef`). */
  private readonly pending = new Map<UUID, Record<string, unknown>[]>();

  /** `POST /imports/{id}/accept`. */
  async accept(ctx: RequestContext, id: UUID, raw: unknown) {
    const body = parseM4Input(m4ImportAcceptBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.import.accept', { entity: ref(id) }, async (tctx) => {
      const b = await mustGet(this.store, 'm4ImportBatch', id, tctx);
      if (b.status !== 'validating')
        m4Fail('M4_INVALID_TRANSITION', { from: b.status, action: 'accept' });
      const rows = this.pending.get(id);
      if (!rows) m4Fail('M4_MISSING_FIELD', { field: 'rows' });
      await this.materialize(tctx, b, rows);
      if (b.supersedesId) {
        const old = await mustGet(this.store, 'm4ImportBatch', b.supersedesId, tctx);
        old.status = 'superseded';
        await this.store.update(tctx, 'm4ImportBatch', old);
      }
      Object.assign(b, {
        status: 'accepted',
        acceptedById: tctx.actor.id,
        acceptedAt: nowIso(this.p.clock),
      });
      await this.store.update(tctx, 'm4ImportBatch', b);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: ref(id),
        after: { status: 'accepted' },
        ...(body.reason ? { reason: body.reason } : {}),
      });
      await publish(this.p, tctx, supplyImportBatchAccepted, {
        batchId: id,
        kind: b.kind as 'sales',
        periodStart: b.periodStart,
        periodEnd: b.periodEnd,
        periodClosed: b.periodClosed,
        ...(b.facilityLicenceId ? { facilityLicenceId: b.facilityLicenceId } : {}),
      });
      return b;
    });
    this.pending.delete(id);
    return this.view(row);
  }

  /** Écrit les lignes acceptées dans les tables de M4. */
  private async materialize(
    tctx: TxRequestContext,
    b: ImportBatchRow,
    rows: Record<string, unknown>[],
  ) {
    const lastSale = new Map<UUID, string>();
    for (const r of rows) {
      const pp = r.din ? await this.presentations?.presentationIdByDin(r.din as string) : undefined;
      if (b.kind === 'customers') {
        const [c] = await this.store.find(
          'm4Customer',
          { externalId: r.customer_external_id as string },
          tctx,
        );
        const enc = async (v: unknown, f: string) =>
          v
            ? Buffer.from(
                await this.p.pii.encrypt(m4Ref('import_batch', b.id), `${f}:${String(v)}`),
              ).toString('base64')
            : null;
        const row = {
          id: c?.id ?? newId(this.p.clock),
          externalId: r.customer_external_id as string,
          type: r.customer_type as string,
          legalName: r.legal_name as string,
          address: r.address as string,
          province: r.province as string,
          rsdLicenceNumber: (r.rsd_licence_number as string | undefined) ?? null,
          professionalLicenceNo: (r.professional_licence_no as string | undefined) ?? null,
          contactName: await enc(r.contact_name, 'name'),
          contactEmail: await enc(r.contact_email, 'email'),
          recallContactEmail: (r.recall_contact_email as string | undefined) ?? null,
          ramqWholesaler: r.ramq_wholesaler === true || r.ramq_wholesaler === 'true',
          lastVerifiedAt: null,
          active: r.active !== false && r.active !== 'false',
          deletedAt: null,
          deletedReason: null,
        };
        if (c) await this.store.update(tctx, 'm4Customer', row);
        else await this.store.insert(tctx, 'm4Customer', row);
        continue;
      }
      if (!pp) continue;
      if (b.kind === 'stock_movements') {
        let [lot] = await this.store.find(
          'm4Lot',
          { productPresentationId: pp, lotNumber: r.lot_number as string },
          tctx,
        );
        if (!lot) {
          lot = {
            id: newId(this.p.clock),
            productPresentationId: pp,
            lotNumber: r.lot_number as string,
            manufacturedAt: null,
            expiresAt: r.expiry_date as string,
            licensorPartnerId: null,
            qtyManufacturedOrImported: null,
          };
          await this.store.insert(tctx, 'm4Lot', lot);
        }
        const [customer] = r.customer_external_id
          ? await this.store.find(
              'm4Customer',
              { externalId: r.customer_external_id as string },
              tctx,
            )
          : [];
        const subst = await this.p.products?.designatedSubstanceOf(pp);
        const qty = Number(r.qty_units);
        const m: StockMovementRow = {
          id: newId(this.p.clock),
          batchId: b.id,
          erpMovementId: r.erp_movement_id as string,
          type: r.movement_type as string,
          occurredAt: iso(r.occurred_at as string),
          facilityLicenceId: subst ? this.p.options.defaultFacilityLicenceId : null,
          lotId: lot.id,
          location:
            (r.location_to as string | undefined) ??
            (r.location_from as string | undefined) ??
            'available',
          qtyUnits: qty,
          qtyBase: subst ? m4QtyBaseMg(qty, subst.mgPerUnit) : null,
          customerId: customer?.id ?? null,
          isSample: r.movement_type === 'sample',
          documentRef: (r.document_ref as string | undefined) ?? null,
          writtenOrderRef: (r.written_order_ref as string | undefined) ?? null,
          writtenOrderDate: (r.written_order_date as string | undefined) ?? null,
          correctionOfId: null,
        };
        await this.store.insert(tctx, 'm4StockMovement', m);
        if (m.type === 'sale' && qty < 0) {
          const day = m.occurredAt.slice(0, 10);
          if (!lastSale.has(pp) || (lastSale.get(pp) as string) < day) lastSale.set(pp, day);
        }
      } else if (b.kind === 'demand_forecast') {
        await this.store.insert(tctx, 'm4DemandForecast', {
          id: newId(this.p.clock),
          batchId: b.id,
          productPresentationId: pp,
          weekStart: r.week_start as string,
          qtyUnits: Number(r.qty_units),
        });
      }
      // `licensor_supply` (code du concédant → Partner), `backorders`, `inventory_snapshot` :
      // correspondance des codes à faire avec le référentiel de M0 (non matérialisés, voir le CHANGELOG).
    }
    for (const [pp, day] of lastSale) await this.shortages.watchNoSale(tctx, pp, day);
  }
}
