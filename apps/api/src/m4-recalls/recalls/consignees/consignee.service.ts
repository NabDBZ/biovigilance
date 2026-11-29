/**
 * Destinataires et communications d'un rappel (lot M4-08 ; M4 §3.1 C-4 à C-6, REQ-M4-007,
 * REQ-M4-014).
 *
 * - Liste générée **depuis les ventes importées** (`m4_stock_movement` : ventes, échantillons si
 *   demandé, envois en transit si demandé), sans oubli ni doublon, quantités par lot.
 * - Gel de la liste par signature `approved` (version signée, préalable au lancement).
 * - Avis, accusés (lien unique sans PII : jeton aléatoire), réponses, quantités retournées,
 *   relances : l'échéance d'avis aux clients de la classe est respectée quand **tous** les
 *   destinataires ont `notifiedAt` ; chaque destinataire avisé porte une échéance de relance
 *   (`M4_RECALL_FOLLOWUP_NONRESPONDER`, 2 j puis rappels à 5 et 10 j), respectée à l'accusé.
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4ConsigneeGenerateBodySchema,
  m4ConsigneePatchBodySchema,
  m4EsignBodySchema,
  recallClassRules,
  supplyRecallConsigneeUpdated,
  type m4ConsigneeListSchema,
} from '@biovigil/contracts/m4';
import type { z } from 'zod';
import { meetDeadlines, scheduleDeadline } from '../../common/deadlines.js';
import {
  audit,
  consumeSignature,
  iso,
  m4Fail,
  m4Ref,
  newId,
  nowIso,
  parseM4Input,
  publish,
  signatureChallenge,
  write,
  type M4Platform,
} from '../../common/platform.js';
import type { RecallConsigneeRow, ShippedLot } from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';

/** Vue de la liste (`m4ConsigneeListSchema`). */
export type ConsigneeListView = z.infer<typeof m4ConsigneeListSchema>;

/** Niveau de distribution d'un type de client (M4Customer.type → M4DistributionLevel). */
const LEVEL_OF: Record<string, string> = {
  wholesaler: 'wholesaler',
  licensed_dealer: 'distributor',
  pharmacy: 'retail_pharmacy',
  hospital: 'hospital',
  practitioner: 'practitioner',
  exempted_person: 'consumer',
  minister: 'distributor',
  public_lab: 'clinic',
  licensor: 'importer',
  other: 'distributor',
};

const recallRef = (id: UUID) => m4Ref('recall', id);
const consigneeRef = (id: UUID) => m4Ref('recall_consignee', id);

/** Ligne d'expédition agrégée. */
interface Agg {
  customerId: UUID;
  lots: Map<UUID, ShippedLot>;
}

/** Service des destinataires. */
export class ConsigneeService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
  ) {}

  private view(recallId: UUID, rows: RecallConsigneeRow[], frozen: UUID | null): ConsigneeListView {
    return {
      recallId,
      consignees: rows.map((c) => ({
        id: c.id,
        recallId: c.recallId,
        customerId: c.customerId,
        level: c.level as ConsigneeListView['consignees'][number]['level'],
        shippedByLot: c.shippedByLot,
        notifiedAt: c.notifiedAt,
        notificationChannel: c.notificationChannel as 'email' | null,
        ackReceivedAt: c.ackReceivedAt,
        response: c.response as 'has_stock' | null,
        qtyReportedOnHand: c.qtyReportedOnHand,
        qtyReturned: c.qtyReturned,
        followUpCount: c.followUpCount,
        lastFollowUpAt: c.lastFollowUpAt,
      })),
      frozenDocumentVersionId: frozen,
    };
  }

  async list(ctx: RequestContext, recallId: UUID): Promise<ConsigneeListView> {
    await this.p.authz.assert(ctx, 'm4.recall.read');
    const r = await mustGet(this.store, 'm4Recall', recallId);
    const rows = await this.store.find('m4RecallConsignee', { recallId });
    return this.view(recallId, rows, r.consigneesSignatureId);
  }

  /**
   * Calcule la liste depuis les ventes importées (REQ-M4-014) : chaque client qui a reçu un des
   * lots, une seule fois, avec ses quantités et ses dates d'expédition par lot.
   */
  async compute(
    lotIds: UUID[],
    opts: { includeSamples: boolean; includeInTransit: boolean },
    tctx?: TxRequestContext,
  ): Promise<Agg[]> {
    const byCustomer = new Map<UUID, Agg>();
    for (const lotId of lotIds) {
      for (const m of await this.store.find('m4StockMovement', { lotId }, tctx)) {
        const outbound =
          m.type === 'sale' ||
          (opts.includeSamples && m.type === 'sample') ||
          (opts.includeInTransit && m.type === 'transfer_out');
        if (!outbound || m.qtyUnits >= 0 || !m.customerId) continue;
        if (m.isSample && !opts.includeSamples) continue;
        const agg = byCustomer.get(m.customerId) ?? { customerId: m.customerId, lots: new Map() };
        const day = m.occurredAt.slice(0, 10);
        const cur = agg.lots.get(lotId);
        if (cur) {
          cur.qtyUnits += -m.qtyUnits;
          if (day < cur.firstShip) cur.firstShip = day;
          if (day > cur.lastShip) cur.lastShip = day;
        } else {
          agg.lots.set(lotId, { lotId, qtyUnits: -m.qtyUnits, firstShip: day, lastShip: day });
        }
        byCustomer.set(m.customerId, agg);
      }
    }
    return [...byCustomer.values()];
  }

  /** `POST /recalls/{id}/consignees/generate` (avant le gel seulement). */
  async generate(ctx: RequestContext, recallId: UUID, raw: unknown): Promise<ConsigneeListView> {
    const body = parseM4Input(m4ConsigneeGenerateBodySchema, raw);
    const rows = await write(
      this.p,
      ctx,
      'm4.recall_consignee.manage',
      { entity: recallRef(recallId) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', recallId, tctx);
        if (r.consigneesFrozenAt) {
          m4Fail('M4_INVALID_TRANSITION', { from: 'frozen', action: 'generate_consignees' });
        }
        const existing = await this.store.find('m4RecallConsignee', { recallId }, tctx);
        const aggs = await this.compute(body.lotIds as UUID[], body, tctx);
        const out: RecallConsigneeRow[] = [];
        for (const agg of aggs) {
          const customer = await mustGet(this.store, 'm4Customer', agg.customerId, tctx);
          const shipped = [...agg.lots.values()];
          const prev = existing.find((c) => c.customerId === agg.customerId);
          if (prev) {
            prev.shippedByLot = shipped;
            await this.store.update(tctx, 'm4RecallConsignee', prev);
            out.push(prev);
            continue;
          }
          const row: RecallConsigneeRow = {
            id: newId(this.p.clock),
            recallId,
            customerId: agg.customerId,
            level: LEVEL_OF[customer.type] ?? 'distributor',
            shippedByLot: shipped,
            notifiedAt: null,
            notificationChannel: null,
            ackToken: null,
            ackReceivedAt: null,
            response: null,
            qtyReportedOnHand: null,
            qtyReturned: 0,
            followUpCount: 0,
            lastFollowUpAt: null,
            returnFormAttachmentId: null,
          };
          await this.store.insert(tctx, 'm4RecallConsignee', row);
          out.push(row);
        }
        await audit(this.p, tctx, {
          action: 'create',
          entity: recallRef(recallId),
          after: { consignees: out.length, lotIds: body.lotIds },
          metadata: {
            includeSamples: body.includeSamples,
            includeInTransit: body.includeInTransit,
          },
        });
        return out;
      },
    );
    return this.view(recallId, rows, null);
  }

  /** Instantané signé de la liste (identifiants et quantités seulement). */
  private snapshot(recallId: UUID, rows: RecallConsigneeRow[]): JsonValue {
    return {
      recallId,
      consignees: rows
        .map((c) => ({
          customerId: c.customerId,
          level: c.level,
          lots: c.shippedByLot.map((l) => [l.lotId, l.qtyUnits]),
        }))
        .sort((a, b) => (a.customerId < b.customerId ? -1 : 1)),
    } as JsonValue;
  }

  async freezeChallenge(ctx: RequestContext, recallId: UUID) {
    await this.p.authz.assert(ctx, 'm4.recall.manage', { entity: recallRef(recallId) });
    const rows = await this.store.find('m4RecallConsignee', { recallId });
    if (rows.length === 0) m4Fail('M4_MISSING_FIELD', { field: 'consignees' });
    return signatureChallenge(
      this.p,
      ctx,
      recallRef(recallId),
      this.snapshot(recallId, rows),
      'approved',
    );
  }

  /** `POST /recalls/{id}/consignees/freeze` : version signée de la liste (préalable au lancement). */
  async freeze(ctx: RequestContext, recallId: UUID, raw: unknown): Promise<ConsigneeListView> {
    const body = parseM4Input(m4EsignBodySchema, raw);
    const out = await write(
      this.p,
      ctx,
      'm4.recall.manage',
      { entity: recallRef(recallId) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', recallId, tctx);
        if (r.consigneesFrozenAt) {
          m4Fail('M4_INVALID_TRANSITION', { from: 'frozen', action: 'freeze' });
        }
        const rows = await this.store.find('m4RecallConsignee', { recallId }, tctx);
        if (rows.length === 0) m4Fail('M4_MISSING_FIELD', { field: 'consignees' });
        const sig = await consumeSignature(this.p, tctx, body.esign, 'approved', {
          entity: recallRef(recallId),
          snapshot: this.snapshot(recallId, rows),
        });
        r.consigneesFrozenAt = nowIso(this.p.clock);
        r.consigneesSignatureId = sig.id;
        await this.store.update(tctx, 'm4Recall', r);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: recallRef(recallId),
          after: { consigneesFrozenAt: r.consigneesFrozenAt, consignees: rows.length },
          metadata: { signatureId: sig.id },
        });
        return { rows, sig: sig.id };
      },
    );
    return this.view(recallId, out.rows, out.sig);
  }

  /** `PATCH /recalls/{id}/consignees/{cid}` : avis, accusé, réponse, quantités, relance. */
  async patch(ctx: RequestContext, recallId: UUID, cid: UUID, raw: unknown) {
    const body = parseM4Input(m4ConsigneePatchBodySchema, raw);
    return write(
      this.p,
      ctx,
      'm4.recall_consignee.manage',
      { entity: recallRef(recallId) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Recall', recallId, tctx);
        const c = await mustGet(this.store, 'm4RecallConsignee', cid, tctx);
        if (c.recallId !== recallId)
          m4Fail('M4_NOT_FOUND', { table: 'm4RecallConsignee', id: cid });
        const notifying = body.notifiedAt && !c.notifiedAt;
        if (notifying && r.status !== 'in_progress') {
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'notify_consignee' });
        }
        const now = this.p.clock.now().getTime();
        for (const [field, at] of [
          ['notifiedAt', body.notifiedAt],
          ['ackReceivedAt', body.ackReceivedAt],
          ['followUpAt', body.followUpAt],
        ] as const) {
          if (at && Date.parse(at) > now) m4Fail('M4_KNOWLEDGE_AFTER_CREATION', { field });
        }
        const before = { notifiedAt: c.notifiedAt, ackReceivedAt: c.ackReceivedAt };
        if (body.notifiedAt) c.notifiedAt = iso(body.notifiedAt);
        if (body.notificationChannel) c.notificationChannel = body.notificationChannel;
        if (notifying) c.ackToken = randomBytes(24).toString('base64url');
        if (body.ackReceivedAt) c.ackReceivedAt = iso(body.ackReceivedAt);
        if (body.response) c.response = body.response;
        if (body.qtyReportedOnHand !== undefined) c.qtyReportedOnHand = body.qtyReportedOnHand;
        if (body.qtyReturned !== undefined) c.qtyReturned = body.qtyReturned;
        if (body.returnFormAttachmentId) c.returnFormAttachmentId = body.returnFormAttachmentId;
        if (body.followUpAt) {
          c.followUpCount += 1;
          c.lastFollowUpAt = iso(body.followUpAt);
        }
        await this.store.update(tctx, 'm4RecallConsignee', c);
        await audit(this.p, tctx, {
          action: 'update',
          entity: consigneeRef(cid),
          before,
          after: { notifiedAt: c.notifiedAt, ackReceivedAt: c.ackReceivedAt, response: c.response },
          reason: 'suivi du destinataire du rappel',
        });
        await this.afterChange(tctx, r.id, r.recallClass, c, Boolean(notifying));
        return c;
      },
    );
  }

  /** Accusé par lien unique (sans authentification de BioVigil ni PII). */
  async acknowledge(token: string, input: { response?: string; qtyReportedOnHand?: number }) {
    const system = { ...this.systemContext() };
    return write(this.p, system, null, undefined, async (tctx) => {
      const [c] = await this.store.find('m4RecallConsignee', { ackToken: token }, tctx);
      if (!c) m4Fail('M4_NOT_FOUND', { table: 'm4RecallConsignee' });
      if (!c.ackReceivedAt) c.ackReceivedAt = nowIso(this.p.clock);
      if (input.response) c.response = input.response;
      if (input.qtyReportedOnHand !== undefined) c.qtyReportedOnHand = input.qtyReportedOnHand;
      await this.store.update(tctx, 'm4RecallConsignee', c);
      const r = await mustGet(this.store, 'm4Recall', c.recallId, tctx);
      await audit(this.p, tctx, {
        action: 'update',
        entity: consigneeRef(c.id),
        after: { ackReceivedAt: c.ackReceivedAt, response: c.response },
        reason: 'accusé du destinataire (lien unique)',
      });
      await this.afterChange(tctx, r.id, r.recallClass, c, false);
      return c;
    });
  }

  /** Destinataires avisés sans accusé des rappels en cours (port des relances du travailleur). */
  async pendingConsignees() {
    const out: { recallId: UUID; consigneeId: UUID; notifiedAt: string; followUpCount: number }[] =
      [];
    for (const r of await this.store.find('m4Recall', { status: 'in_progress' })) {
      for (const c of await this.store.find('m4RecallConsignee', { recallId: r.id })) {
        if (c.notifiedAt && !c.ackReceivedAt) {
          out.push({
            recallId: r.id,
            consigneeId: c.id,
            notifiedAt: c.notifiedAt,
            followUpCount: c.followUpCount,
          });
        }
      }
    }
    return out;
  }

  /** Contexte système de l'accusé par lien (fourni par l'assemblage). */
  systemContext: () => RequestContext = () => {
    throw new Error('contexte système non configuré');
  };

  /** Échéances : avis à tous (classe), relance par destinataire, publication du suivi. */
  private async afterChange(
    tctx: TxRequestContext,
    recallId: UUID,
    recallClass: 'I' | 'II' | 'III',
    c: RecallConsigneeRow,
    notified: boolean,
  ) {
    const ref = recallRef(recallId);
    if (notified && c.notifiedAt) {
      await scheduleDeadline(
        this.p,
        tctx,
        'M4_RECALL_FOLLOWUP_NONRESPONDER',
        consigneeRef(c.id),
        c.notifiedAt,
      );
    }
    if (c.ackReceivedAt) {
      await meetDeadlines(this.p, tctx, consigneeRef(c.id), 'M4_RECALL_FOLLOWUP_NONRESPONDER', {
        kind: 'entity_state',
        ref: `consignee:${c.id}:acknowledged`,
        metAt: c.ackReceivedAt,
      });
    }
    const all = await this.store.find('m4RecallConsignee', { recallId }, tctx);
    if (all.length > 0 && all.every((x) => x.notifiedAt)) {
      const last = all
        .map((x) => x.notifiedAt as string)
        .sort()
        .at(-1) as string;
      await meetDeadlines(this.p, tctx, ref, recallClassRules(recallClass).customerNotice, {
        kind: 'entity_state',
        ref: `recall:${recallId}:all_consignees_notified`,
        metAt: last,
      });
    }
    await publish(this.p, tctx, supplyRecallConsigneeUpdated, {
      recallId,
      consigneeId: c.id,
      occurredAt: nowIso(this.p.clock),
    });
  }
}
