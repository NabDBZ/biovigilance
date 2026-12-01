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
  m4ImportManifestSchema,
  m4QtyBaseMg,
  parseM4ImportCsv,
  parseM4ImportFileName,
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

/** Lignes de données distinctes portant au moins une erreur bloquante (contrôle du nombre de lignes). */
const countRowIssues = (issues: readonly M4ImportIssue[]) =>
  new Set(
    issues
      .filter((i) => i.severity === 'blocking' && i.rowNumber > 0 && i.code !== 'E_HEADER_INVALID')
      .map((i) => i.rowNumber),
  ).size;

/** Référentiel des présentations (DIN) lu par l'API de M0. */
export interface M4PresentationLookup {
  presentationIdByDin(din: string): Promise<UUID | undefined>;
}

/** Correspondance des codes de concédant (fichier `licensor_supply`) avec les partenaires de M0. */
export interface M4LicensorLookup {
  partnerIdByCode(code: string): Promise<UUID | undefined>;
}

/** Service d'import. */
export class ImportService {
  /** Référentiel des DIN (injecté ; absent : tout DIN est inconnu, rejet prudent). */
  presentations: M4PresentationLookup | undefined;
  /** Code du concédant → `Partner` (injecté ; absent : tout code est inconnu, rejet prudent). */
  licensors: M4LicensorLookup | undefined;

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
      if (kind === 'licensor_supply') {
        const code = data.licensor_code as string;
        if (!(await this.licensors?.partnerIdByCode(code))) {
          add(rowNumber, 'licensor_code', 'E_UNKNOWN_LICENSOR', 'code du concédant inconnu');
        }
      }
      if (kind === 'backorders') {
        const [c] = await this.store.find('m4Customer', {
          externalId: data.customer_external_id as string,
        });
        if (!c) add(rowNumber, 'customer_external_id', 'E_UNKNOWN_CUSTOMER', 'client inconnu');
      }
      if (kind === 'inventory_snapshot' && pp) {
        const [lot] = await this.store.find('m4Lot', {
          productPresentationId: pp,
          lotNumber: data.lot_number as string,
        });
        if (!lot) add(rowNumber, 'lot_number', 'E_UNKNOWN_LOT_NO_EXPIRY', 'lot inconnu');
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
    file?: { name: string; bytes: Uint8Array; mime: string; issues: M4ImportIssue[] },
  ) {
    const b = parseM4Input(m4ImportCreateBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.import.upload');
    const [existing] = await this.store.find('m4ImportBatch', { sha256: b.sha256 });
    if (existing) return this.view(existing);
    const issues: M4ImportIssue[] = [...(file?.issues ?? [])];
    // Dépôt JSON : SHA-256 du contenu canonique ; fichier : SHA-256 des octets (vérifié en amont).
    if (!file && sha256Hex(canonicalJson(b.rows)) !== b.sha256) {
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
    // Lignes en attente et fichier source conservés en WORM (REQ-M4-071) : l'acceptation relit les
    // lignes depuis le stockage (redémarrage du processus sans perte).
    const kept = blocking === 0 ? await this.keep(ctx, b.kind, b.rows, file) : undefined;
    const row = await write(this.p, ctx, null, undefined, async (tctx) => {
      const batch: ImportBatchRow = {
        id: newId(this.p.clock),
        kind: b.kind,
        source,
        schemaVersion: b.schemaVersion,
        fileRef: kept?.rowsFileId ?? null,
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
        ...(kept
          ? {
              metadata: {
                rowsFileId: kept.rowsFileId,
                ...(kept.sourceFileId ? { sourceFileId: kept.sourceFileId } : {}),
                retainUntil: kept.retainUntil,
              },
            }
          : {}),
      });
      await publish(this.p, tctx, supplyImportBatchReceived, {
        batchId: batch.id,
        kind: batch.kind as 'sales',
        occurredAt: batch.receivedAt,
        actorId: tctx.actor.id,
      });
      return batch;
    });
    // Cache du processus ; la source de vérité est l'objet WORM `fileRef` quand le stockage existe.
    if (blocking === 0) this.pending.set(row.id, b.rows);
    return this.view(row);
  }

  /** Lignes validées en attente d'acceptation (cache ; l'objet WORM `fileRef` fait foi). */
  private readonly pending = new Map<UUID, Record<string, unknown>[]>();

  /**
   * Conserve en WORM les lignes validées (JSON canonique) et, pour un dépôt de fichier, le fichier
   * source : au moins le plus long de « DLU la plus tardive + 1 an » et « 2 ans » (REQ-M4-071).
   */
  private async keep(
    ctx: RequestContext,
    kind: string,
    rows: Record<string, unknown>[],
    file?: { name: string; bytes: Uint8Array; mime: string },
  ) {
    if (!this.p.storage) return undefined;
    const now = this.p.clock.now();
    let until = Date.UTC(now.getUTCFullYear() + 2, now.getUTCMonth(), now.getUTCDate());
    for (const r of rows) {
      const exp =
        typeof r.expiry_date === 'string' ? Date.parse(`${r.expiry_date}T00:00:00Z`) : NaN;
      if (Number.isFinite(exp)) until = Math.max(until, exp + 366 * 86_400_000);
    }
    const retainUntil = new Date(until).toISOString();
    const worm = { retainUntil: retainUntil as never };
    const stored = await this.p.storage.put(ctx, {
      bytes: new TextEncoder().encode(canonicalJson(rows)),
      mime: 'application/json',
      filename: `m4-import-${kind}-rows.json`,
      worm,
    });
    const source = file
      ? await this.p.storage.put(ctx, {
          bytes: file.bytes,
          mime: file.mime,
          filename: file.name,
          worm,
        })
      : undefined;
    return { rowsFileId: stored.fileId, sourceFileId: source?.fileId, retainUntil };
  }

  /** Lignes d'un lot : cache du processus, sinon l'objet WORM `fileRef`. */
  private async rowsOf(ctx: RequestContext, b: ImportBatchRow) {
    const cached = this.pending.get(b.id);
    if (cached) return cached;
    if (!b.fileRef || !this.p.storage) return undefined;
    const f = await this.p.storage.get(ctx, b.fileRef as UUID);
    const text = await new Response(f.stream as ReadableStream).text();
    return JSON.parse(text) as Record<string, unknown>[];
  }

  /**
   * Dépôt d'un fichier CSV ou JSONL avec son manifeste (`POST /imports` multipart, relève SFTP) :
   * nom conforme (`<kind>_<AAAAMMJJ>_<seq>.csv|jsonl`), type identique au manifeste, SHA-256 des
   * octets égal au manifeste, nombre de lignes égal ; puis même validation que le dépôt JSON.
   */
  async createFromFile(
    ctx: RequestContext,
    input: { name: string; bytes: Uint8Array; manifest: unknown },
    source: 'sftp_file' | 'manual_upload' = 'manual_upload',
  ) {
    const manifest = parseM4Input(m4ImportManifestSchema, input.manifest);
    const name = parseM4ImportFileName(input.name);
    const issues: M4ImportIssue[] = [];
    const issue = (code: M4ImportIssue['code'], message: string) =>
      issues.push({ rowNumber: 0, field: null, code, severity: 'blocking', message });
    if (!name || name.kind !== manifest.kind) {
      issue('E_MANIFEST_MISMATCH', 'nom de fichier non conforme au manifeste');
    }
    if (sha256Hex(input.bytes) !== manifest.sha256) issue('E_HASH_MISMATCH', 'hachage incohérent');
    const text = new TextDecoder().decode(input.bytes);
    const parsed =
      name?.format === 'csv'
        ? parseM4ImportCsv(manifest.kind, text)
        : parseM4ImportJsonl(manifest.kind, text);
    if (
      !parsed.rejected &&
      parsed.rows.length + countRowIssues(parsed.issues) !== manifest.rowCount
    ) {
      issue('E_MANIFEST_MISMATCH', 'nombre de lignes différent du manifeste');
    }
    // Erreurs propres au fichier (en-tête, cellules, types) : les lignes rejetées n'y reviennent pas.
    issues.push(...parsed.issues);
    let supersedes: UUID | undefined;
    if (manifest.supersedes) {
      const [old] = await this.store.find('m4ImportBatch', { sha256: manifest.supersedes });
      if (old) supersedes = old.id;
      else issue('E_MANIFEST_MISMATCH', 'lot remplacé inconnu');
    }
    return this.create(
      ctx,
      {
        kind: manifest.kind,
        schemaVersion: manifest.schemaVersion,
        periodStart: manifest.periodStart,
        periodEnd: manifest.periodEnd,
        periodClosed: manifest.periodClosed,
        ...(manifest.facilityLicenceNumber
          ? { facilityLicenceNumber: manifest.facilityLicenceNumber }
          : {}),
        sha256: manifest.sha256,
        ...(supersedes ? { supersedes } : {}),
        rows: parsed.rows.map((r) => r.data as Record<string, string | number | boolean | null>),
      },
      source,
      {
        name: input.name,
        bytes: input.bytes,
        mime: name?.format === 'csv' ? 'text/csv' : 'application/x-ndjson',
        issues,
      },
    );
  }

  /** `POST /imports/{id}/accept`. */
  async accept(ctx: RequestContext, id: UUID, raw: unknown) {
    const body = parseM4Input(m4ImportAcceptBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.import.accept', { entity: ref(id) }, async (tctx) => {
      const b = await mustGet(this.store, 'm4ImportBatch', id, tctx);
      if (b.status !== 'validating')
        m4Fail('M4_INVALID_TRANSITION', { from: b.status, action: 'accept' });
      const rows = await this.rowsOf(tctx, b);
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
    const snapshots = new Map<string, UUID>();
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
      } else if (b.kind === 'licensor_supply') {
        const partner = await this.licensors?.partnerIdByCode(r.licensor_code as string);
        if (!partner) continue;
        await this.store.insert(tctx, 'm4SupplyForecast', {
          id: newId(this.p.clock),
          batchId: b.id,
          productPresentationId: pp,
          licensorPartnerId: partner,
          expectedReceiptWeek: r.expected_receipt_week as string,
          qtyUnits: Number(r.qty_units),
          status: r.status as string,
          delayReason: (r.delay_reason as string | undefined) ?? null,
        });
      } else if (b.kind === 'backorders') {
        const [c] = await this.store.find(
          'm4Customer',
          { externalId: r.customer_external_id as string },
          tctx,
        );
        if (!c) continue;
        await this.store.insert(tctx, 'm4Backorder', {
          id: newId(this.p.clock),
          batchId: b.id,
          asOf: String(r.as_of).slice(0, 10),
          productPresentationId: pp,
          customerId: c.id,
          qtyUnitsBackordered: Number(r.qty_units_backordered),
          orderDate: r.order_date as string,
        });
      } else if (b.kind === 'inventory_snapshot') {
        const [lot] = await this.store.find(
          'm4Lot',
          { productPresentationId: pp, lotNumber: r.lot_number as string },
          tctx,
        );
        if (!lot) continue;
        // Un instantané par date et nature (physique ou théorique) dans le lot importé.
        const asOf = instant(String(r.as_of));
        const physical = r.is_physical_count === true || r.is_physical_count === 'true';
        const key = `${asOf}|${physical}`;
        let snapshotId = snapshots.get(key);
        if (!snapshotId) {
          snapshotId = newId(this.p.clock);
          snapshots.set(key, snapshotId);
          await this.store.insert(tctx, 'm4InventorySnapshot', {
            id: snapshotId,
            batchId: b.id,
            facilityLicenceId: b.facilityLicenceId ?? this.p.options.defaultFacilityLicenceId,
            asOf,
            // Un inventaire physique importé n'est jamais l'inventaire signé du rapport mensuel
            // (deux personnes distinctes, `POST /rsd/physical-counts`) : consigné, non retenu.
            isPhysicalCount: false,
            countedById: null,
            verifiedById: null,
            signedDocVersionId: null,
          });
        }
        const subst = await this.p.products?.designatedSubstanceOf(pp);
        const qty = Number(r.qty_units);
        await this.store.insert(tctx, 'm4InventoryLine', {
          id: newId(this.p.clock),
          snapshotId,
          lotId: lot.id,
          location: r.location as string,
          qtyTheoretical: physical ? null : qty,
          qtyPhysical: physical ? qty : null,
          qtyBase: subst ? m4QtyBaseMg(qty, subst.mgPerUnit) : null,
        });
      }
    }
    for (const [pp, day] of lastSale) await this.shortages.watchNoSale(tctx, pp, day);
  }
}
