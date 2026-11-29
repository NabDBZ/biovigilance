/**
 * Retours et commandes écrites (lot M4-10 ; M4 §3.1 C-7, F-5 ; GUI-0001 C.02.014 ; RSD art. 53,
 * 56, 65, 76, 92(3) ; REQ-M4-018, REQ-M4-059, REQ-M4-060, REQ-M4-062, REQ-M4-063).
 *
 * - Retour d'une substance désignée : **commande écrite de Biomed** signée (`approved`) par une
 *   personne désignée RQ ou RQS, obligatoire pour **tout** retour (QO-36,
 *   `m4.rsd.written_order_required`), y compris d'un hôpital ou d'un praticien (base « à
 *   confirmer » exigée) ; sinon `M4_RETURN_MISSING_WRITTEN_ORDER`.
 * - Réception : présence du RQ ou d'un RQS (art. 53), emballage scellé et inviolable (art. 65),
 *   dénombrement ; un écart sur une substance désignée ouvre un incident RSD (écart d'inventaire).
 * - Quarantaine, puis décision écrite de l'AQ (`approved`) : **destruction par défaut** ; remise en
 *   stock seulement après une évaluation écrite (C.02.014 interp. 4).
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4AddMonths,
  m4ReturnAuthorizeBodySchema,
  m4ReturnCreateBodySchema,
  m4ReturnQaDecisionBodySchema,
  m4ReturnReceiveBodySchema,
  m4WrittenOrderBodySchema,
  supplyReturnAuthorized,
  supplyReturnDisposed,
  supplyReturnReceived,
  supplyWrittenOrderSigned,
} from '@biovigil/contracts/m4';
import type { M4NumberAllocator } from '../common/numbering.js';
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
  torontoYear,
  write,
  type M4Platform,
} from '../common/platform.js';
import type { RsdIncidentService } from '../rsd/incidents/incident.service.js';
import type { ReturnLineRow, ReturnRow, WrittenOrderRow } from '../store/model.js';
import { mustGet, type M4Store } from '../store/store.js';

const ref = (id: UUID) => m4Ref('return', id);
const oref = (id: UUID) => m4Ref('written_order', id);
const QP_ROLES = ['qp', 'aqp'];

/** Dispositions proposées à l'AQ : destruction seule sans évaluation écrite (REQ-M4-018). */
export function dispositionOptions(hasWrittenEvaluation: boolean): string[] {
  return hasWrittenEvaluation ? ['destroy', 'restock', 'return_to_licensor'] : ['destroy'];
}

/** Service des retours. */
export class ReturnService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
    private readonly rsd: RsdIncidentService,
  ) {}

  async view(r: ReturnRow) {
    const lines = await this.store.find('m4ReturnLine', { returnId: r.id });
    return {
      id: r.id,
      number: r.number,
      type: r.type,
      customerId: r.customerId,
      recallId: r.recallId,
      controlled: r.controlled,
      writtenOrderId: r.writtenOrderId,
      authorizationNo: r.authorizationNo,
      receivedAt: r.receivedAt,
      qpPresentPersonId: r.qpPresentPersonId,
      tamperEvident: r.tamperEvident,
      qaEvaluation: r.qaEvaluation,
      qaDecisionAt: r.qaDecisionAt,
      disposition: r.disposition,
      status: r.status,
      lines: lines.map((l) => ({
        lotId: l.lotId,
        qtyDeclared: l.qtyDeclared,
        qtyReceived: l.qtyReceived,
        discrepancy: l.discrepancy,
      })),
      dispositionOptions: dispositionOptions(Boolean(r.qaEvaluation)),
    };
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.return.read');
    return this.view(await mustGet(this.store, 'm4Return', id));
  }

  /** `POST /returns`. */
  async create(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4ReturnCreateBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.return.authorize', undefined, async (tctx) => {
      const now = nowIso(this.p.clock);
      const r: ReturnRow = {
        id: newId(this.p.clock),
        number: await this.numbers.next(tctx, 'RET', torontoYear(now)),
        type: b.type,
        customerId: b.customerId as UUID,
        recallId: (b.recallId as UUID | undefined) ?? null,
        controlled: b.controlled,
        writtenOrderId: null,
        authorizationNo: null,
        receivedAt: null,
        receivedById: null,
        qpPresentPersonId: null,
        tamperEvident: null,
        qaEvaluation: null,
        qaDecisionById: null,
        qaDecisionAt: null,
        disposition: null,
        incidentId: null,
        status: 'requested',
        createdAt: now,
      };
      await this.store.insert(tctx, 'm4Return', r);
      for (const l of b.lines) {
        const line: ReturnLineRow = {
          id: newId(this.p.clock),
          returnId: r.id,
          lotId: l.lotId as UUID,
          qtyDeclared: l.qtyDeclared,
          qtyReceived: null,
          discrepancy: null,
        };
        await this.store.insert(tctx, 'm4ReturnLine', line);
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref(r.id),
        after: { number: r.number, type: r.type, controlled: r.controlled },
      });
      return r;
    });
    return this.view(row);
  }

  async writtenOrderChallenge(ctx: RequestContext, raw: Record<string, unknown>) {
    await this.p.authz.assert(ctx, 'm4.written_order.sign');
    const { esign: _e, ...data } = raw;
    return signatureChallenge(
      this.p,
      ctx,
      oref(data.counterpartyId as UUID),
      data as JsonValue,
      'approved',
    );
  }

  /** `POST /written-orders` : commande écrite signée par une personne désignée RQ ou RQS. */
  async writtenOrder(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4WrittenOrderBodySchema, raw);
    const roles = this.p.persons
      ? await this.p.persons.activeRegulatoryRoles(b.signedByPersonId as UUID, nowIso(this.p.clock))
      : [];
    if (!roles.some((r) => QP_ROLES.includes(r))) {
      m4Fail('M4_WITNESS_NOT_QUALIFIED', { role: 'written_order_signer', required: QP_ROLES });
    }
    return write(this.p, ctx, 'm4.written_order.sign', undefined, async (tctx) => {
      const { esign, ...data } = b;
      const sig = await consumeSignature(this.p, tctx, esign, 'approved', {
        entity: oref(b.counterpartyId as UUID),
        snapshot: data as JsonValue,
      });
      const o: WrittenOrderRow = {
        id: newId(this.p.clock),
        number: await this.numbers.next(tctx, 'CMD', torontoYear(nowIso(this.p.clock))),
        counterpartyId: b.counterpartyId as UUID,
        basis: b.basis,
        forDestruction: b.forDestruction,
        orderDate: b.orderDate,
        signedByPersonId: b.signedByPersonId as UUID,
        signatureId: sig.id,
        documentVersionId: null,
        lines: b.lines as JsonValue,
        // Conservation : au moins 2 ans (RSD art. 87 b)).
        retentionUntil: m4AddMonths(b.orderDate, 24),
      };
      await this.store.insert(tctx, 'm4WrittenOrder', o);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: oref(o.id),
        after: { number: o.number, basis: o.basis },
      });
      await publish(this.p, tctx, supplyWrittenOrderSigned, {
        writtenOrderId: o.id,
        occurredAt: nowIso(this.p.clock),
        actorId: tctx.actor.id,
      });
      return o;
    });
  }

  /** `POST /returns/{id}/authorize` : commande écrite obligatoire pour une substance désignée. */
  async authorize(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4ReturnAuthorizeBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.return.authorize',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Return', id, tctx);
        if (r.status !== 'requested')
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'authorize' });
        const required = r.controlled && (await this.p.flags.bool('RSD_WRITTEN_ORDER_REQUIRED'));
        if (required || (r.controlled && b.writtenOrderId)) {
          if (!b.writtenOrderId) m4Fail('M4_RETURN_MISSING_WRITTEN_ORDER', { returnId: id });
          const o = await this.store.get('m4WrittenOrder', b.writtenOrderId as UUID, tctx);
          if (!o || o.counterpartyId !== r.customerId) {
            m4Fail('M4_RETURN_MISSING_WRITTEN_ORDER', { returnId: id, reason2: 'counterparty' });
          }
        }
        Object.assign(r, {
          status: 'authorized',
          authorizationNo: b.authorizationNo,
          writtenOrderId: (b.writtenOrderId as UUID | undefined) ?? null,
        });
        await this.store.update(tctx, 'm4Return', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(id),
          after: { status: 'authorized' },
        });
        await publish(this.p, tctx, supplyReturnAuthorized, {
          returnId: id,
          occurredAt: nowIso(this.p.clock),
          actorId: tctx.actor.id,
        });
        return r;
      },
    );
    return this.view(row);
  }

  /** `POST /returns/{id}/receive` : RQ présent (RSD), emballage intact, dénombrement, quarantaine. */
  async receive(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4ReturnReceiveBodySchema, raw);
    const r0 = await mustGet(this.store, 'm4Return', id);
    if (r0.controlled) {
      const roles =
        this.p.persons && b.qpPresentPersonId
          ? await this.p.persons.activeRegulatoryRoles(
              b.qpPresentPersonId as UUID,
              iso(b.receivedAt),
            )
          : [];
      if (!roles.some((x) => QP_ROLES.includes(x))) {
        m4Fail('M4_WITNESS_NOT_QUALIFIED', { role: 'qp_present', required: QP_ROLES });
      }
    }
    const row = await write(
      this.p,
      ctx,
      'm4.return.authorize',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Return', id, tctx);
        if (!['authorized', 'in_transit'].includes(r.status)) {
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'receive' });
        }
        let diff = 0;
        for (const l of await this.store.find('m4ReturnLine', { returnId: id }, tctx)) {
          const got = b.lines.find((x) => x.lotId === l.lotId)?.qtyReceived ?? 0;
          Object.assign(l, { qtyReceived: got, discrepancy: got - l.qtyDeclared });
          diff += Math.abs(got - l.qtyDeclared);
          await this.store.update(tctx, 'm4ReturnLine', l);
        }
        Object.assign(r, {
          status: 'quarantined',
          receivedAt: iso(b.receivedAt),
          receivedById: tctx.actor.id,
          qpPresentPersonId: (b.qpPresentPersonId as UUID | undefined) ?? null,
          tamperEvident: b.tamperEvident,
        });
        // Écart ou emballage non intact sur une substance désignée : incident RSD (prudence).
        if (r.controlled && (diff > 0 || !b.tamperEvident)) {
          const inc = await this.rsd.createInTx(tctx, {
            facilityLicenceId: this.p.options.defaultFacilityLicenceId,
            knowledgeAt: iso(b.receivedAt),
            type: 'undetermined',
            description: `Retour ${r.number} : écart de ${diff} unité(s)${b.tamperEvident ? '' : ', emballage non intact'}.`,
            lines: [],
            backdatedReason: 'jour 0 = réception du retour',
          } as never);
          r.incidentId = inc.id;
        }
        await this.store.update(tctx, 'm4Return', r);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(id),
          after: { status: r.status, discrepancy: diff, tamperEvident: b.tamperEvident },
        });
        await publish(this.p, tctx, supplyReturnReceived, {
          returnId: id,
          occurredAt: nowIso(this.p.clock),
          actorId: tctx.actor.id,
        });
        return r;
      },
    );
    return this.view(row);
  }

  async qaChallenge(
    ctx: RequestContext,
    id: UUID,
    input: { qaEvaluation: string; disposition: string },
  ) {
    await this.p.authz.assert(ctx, 'm4.return.qa_decide');
    return signatureChallenge(this.p, ctx, ref(id), { id, ...input }, 'approved');
  }

  /** `POST /returns/{id}/qa-decision` (signature `approved`) ; destruction par défaut. */
  async qaDecision(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4ReturnQaDecisionBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.return.qa_decide',
      { entity: ref(id) },
      async (tctx) => {
        const r = await mustGet(this.store, 'm4Return', id, tctx);
        if (r.status !== 'quarantined')
          m4Fail('M4_INVALID_TRANSITION', { from: r.status, action: 'qa_decision' });
        if (!dispositionOptions(Boolean(b.qaEvaluation.trim())).includes(b.disposition)) {
          m4Fail('M4_MISSING_FIELD', { field: 'qaEvaluation' });
        }
        const sig = await consumeSignature(this.p, tctx, b.esign, 'approved', {
          entity: ref(id),
          snapshot: { id, qaEvaluation: b.qaEvaluation, disposition: b.disposition },
        });
        Object.assign(r, {
          qaEvaluation: b.qaEvaluation,
          disposition: b.disposition,
          qaDecisionById: sig.signerUserId,
          qaDecisionAt: sig.signedAt,
          status:
            b.disposition === 'restock'
              ? 'restocked'
              : b.disposition === 'destroy'
                ? 'pending_destruction'
                : 'returned_to_licensor',
        });
        await this.store.update(tctx, 'm4Return', r);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: ref(id),
          after: { status: r.status, disposition: r.disposition },
        });
        await publish(this.p, tctx, supplyReturnDisposed, {
          returnId: id,
          disposition: b.disposition as 'destroy',
        });
        return r;
      },
    );
    return this.view(row);
  }

  /** Quantités retournées (reçues) par lot pour un rappel (réconciliation, M4-09). */
  async returnedByLot(recallId: UUID, tctx?: TxRequestContext): Promise<Map<UUID, number>> {
    const out = new Map<UUID, number>();
    for (const r of await this.store.find('m4Return', { recallId }, tctx)) {
      if (!r.receivedAt) continue;
      for (const l of await this.store.find('m4ReturnLine', { returnId: r.id }, tctx)) {
        out.set(l.lotId, (out.get(l.lotId) ?? 0) + (l.qtyReceived ?? 0));
      }
    }
    return out;
  }
}
