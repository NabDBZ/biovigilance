/**
 * Destructions de substances désignées (lot M4-16 ; RSD art. 71 à 74, CS-GD-016 ; REQ-M4-055 à
 * REQ-M4-058) : planification, demande signée `authored` par le RQ ou un RQS et transmise par M6
 * (destructions@hc-sc.gc.ca, mode paquet), autorisation ou refus de Santé Canada, exécution
 * (**interdite sans autorisation** : `M4_DESTRUCTION_NOT_AUTHORIZED`), témoins distincts dont au
 * moins une personne désignée RP, RQ ou RQS sur place (`M4_WITNESS_NOT_QUALIFIED`) ou présence du
 * RQ ou d'un RQS hors site, déclaration commune signée (`witnessed`) avec la **signature
 * manuscrite numérisée en plus** (`m4.rsd.wet_ink_destruction`, QO-33), consignation au registre.
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m4DestructionAuthorizationBodySchema,
  m4DestructionCreateBodySchema,
  m4DestructionDeclarationBodySchema,
  m4DestructionPerformBodySchema,
  m4DestructionRequestBodySchema,
  supplyDestructionAuthorized,
  supplyDestructionRecorded,
  supplyDestructionRequested,
} from '@biovigil/contracts/m4';
import { meetDeadlines, scheduleDeadline } from '../../common/deadlines.js';
import type { M4NumberAllocator } from '../../common/numbering.js';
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
} from '../../common/platform.js';
import { m4Destination } from '../../common/submissions.js';
import type { DestructionLineRow, DestructionRow } from '../../store/model.js';
import { mustGet, type M4Store } from '../../store/store.js';

const ref = (id: UUID) => m4Ref('destruction', id);
/** Désignations qualifiantes d'un témoin sur place (art. 71). */
const WITNESS_ROLES = ['rp', 'qp', 'aqp'];
/** Désignations du RQ ou d'un RQS. */
const QP_ROLES = ['qp', 'aqp'];

/** Service des destructions. */
export class DestructionService {
  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
  ) {}

  private async roles(personId: UUID | null | undefined, at: string): Promise<string[]> {
    if (!personId || !this.p.persons) return [];
    return this.p.persons.activeRegulatoryRoles(personId, at);
  }

  async view(d: DestructionRow) {
    const lines = await this.store.find('m4DestructionLine', { destructionId: d.id });
    return {
      ...d,
      lines: lines.map((l) => ({
        lotId: l.lotId,
        qtyUnits: l.qtyUnits,
        ...(l.qtyBase ? { qtyBase: l.qtyBase } : {}),
        ...(l.marketValueCad ? { marketValueCad: l.marketValueCad } : {}),
        origin: l.origin,
        ...(l.returnId ? { returnId: l.returnId } : {}),
        ...(l.recallId ? { recallId: l.recallId } : {}),
      })),
      deadlines: await this.p.deadlines.listForEntity(ref(d.id)),
    };
  }

  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.destruction.read');
    return this.view(await mustGet(this.store, 'm4Destruction', id));
  }

  /** `POST /rsd/destructions` (planification). */
  async plan(ctx: RequestContext, raw: unknown) {
    const b = parseM4Input(m4DestructionCreateBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.destruction.request', undefined, async (tctx) => {
      const plannedAt = iso(b.plannedAt);
      const d: DestructionRow = {
        id: newId(this.p.clock),
        number: await this.numbers.next(tctx, 'DES', torontoYear(plannedAt)),
        facilityLicenceId: b.facilityLicenceId as UUID,
        mode: b.mode,
        vendorPartnerId: (b.vendorPartnerId as UUID | undefined) ?? null,
        method: b.method,
        plannedAt,
        requestDocVersionId: null,
        requestSignatureId: null,
        requestSubmissionId: null,
        hcAuthorizationRef: null,
        authorizedAt: null,
        performedAt: null,
        performerPersonId: null,
        witness1PersonId: null,
        witness2PersonId: null,
        vendorWitnessName: null,
        qpPresentPersonId: null,
        declarationDocVersionId: null,
        wetInkAttachmentId: null,
        status: 'planned',
        createdAt: nowIso(this.p.clock),
      };
      await this.store.insert(tctx, 'm4Destruction', d);
      for (const l of b.lines) {
        const line: DestructionLineRow = {
          id: newId(this.p.clock),
          destructionId: d.id,
          lotId: l.lotId as UUID,
          qtyUnits: l.qtyUnits,
          qtyBase: l.qtyBase ?? null,
          marketValueCad: l.marketValueCad ?? null,
          origin: l.origin,
          returnId: (l.returnId as UUID | undefined) ?? null,
          recallId: (l.recallId as UUID | undefined) ?? null,
        };
        await this.store.insert(tctx, 'm4DestructionLine', line);
      }
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref(d.id),
        after: { number: d.number, mode: d.mode, plannedAt, lines: b.lines.length },
      });
      return d;
    });
    return this.view(row);
  }

  private snapshot(d: DestructionRow, action: string, extra: Record<string, JsonValue> = {}) {
    return {
      id: d.id,
      number: d.number,
      action,
      method: d.method,
      plannedAt: d.plannedAt,
      ...extra,
    };
  }

  async challenge(
    ctx: RequestContext,
    id: UUID,
    action: 'request' | 'declaration',
    docVersionId: UUID,
  ) {
    await this.p.authz.assert(
      ctx,
      action === 'request' ? 'm4.destruction.request' : 'm4.destruction.witness',
    );
    const d = await mustGet(this.store, 'm4Destruction', id);
    return signatureChallenge(
      this.p,
      ctx,
      ref(id),
      this.snapshot(d, action, { docVersionId }),
      action === 'request' ? 'authored' : 'witnessed',
    );
  }

  /** `POST /rsd/destructions/{id}/request` : demande signée par le RQ ou un RQS, transmise par M6. */
  async request(ctx: RequestContext, id: UUID, raw: unknown, signerPersonId?: UUID) {
    const b = parseM4Input(m4DestructionRequestBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.destruction.request', { entity: ref(id) });
    const d0 = await mustGet(this.store, 'm4Destruction', id);
    if (d0.status !== 'planned')
      m4Fail('M4_INVALID_TRANSITION', { from: d0.status, action: 'request' });
    // §4, contrôle 1 : désignation active `qp`/`aqp` du signataire (personne liée à l'utilisateur).
    const signerRoles = await this.roles(signerPersonId, nowIso(this.p.clock));
    if (!signerRoles.some((r) => QP_ROLES.includes(r))) {
      m4Fail('M4_WITNESS_NOT_QUALIFIED', { role: 'signer', required: QP_ROLES });
    }
    const signed = await write(this.p, ctx, null, undefined, async (tctx) => {
      const d = await mustGet(this.store, 'm4Destruction', id, tctx);
      const sig = await consumeSignature(this.p, tctx, b.esign, 'authored', {
        entity: ref(id),
        snapshot: this.snapshot(d, 'request', { docVersionId: b.requestDocVersionId }),
      });
      Object.assign(d, {
        status: 'request_signed',
        requestDocVersionId: b.requestDocVersionId,
        requestSignatureId: sig.id,
      });
      await this.store.update(tctx, 'm4Destruction', d);
      await audit(this.p, tctx, { action: 'sign', entity: ref(id), after: { status: d.status } });
      return d;
    });
    const dest = m4Destination('rsd_destruction');
    const sub = await this.p.submissions.request({
      sourceModule: 'm4',
      sourceRef: `m4:destruction:${id}:request`,
      sourceEntity: ref(id),
      authority: dest.authority,
      ...(dest.channel ? { channelHint: dest.channel } : {}),
      documentVersionIds: [b.requestDocVersionId as UUID],
    });
    const row = await write(this.p, ctx, null, undefined, async (tctx) => {
      const d = await mustGet(this.store, 'm4Destruction', signed.id, tctx);
      Object.assign(d, { status: 'request_sent', requestSubmissionId: sub.submissionId });
      await this.store.update(tctx, 'm4Destruction', d);
      await audit(this.p, tctx, {
        action: 'submit',
        entity: ref(id),
        after: { submissionId: sub.submissionId, addresses: dest.addresses },
      });
      await publish(this.p, tctx, supplyDestructionRequested, {
        destructionId: id,
        occurredAt: nowIso(this.p.clock),
        actorId: tctx.actor.id,
      });
      return d;
    });
    return this.view(row);
  }

  /** `POST /rsd/destructions/{id}/authorization` : décision de Santé Canada (pièce jointe). */
  async authorization(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4DestructionAuthorizationBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.destruction.request',
      { entity: ref(id) },
      async (tctx) => {
        const d = await mustGet(this.store, 'm4Destruction', id, tctx);
        if (d.status !== 'request_sent')
          m4Fail('M4_INVALID_TRANSITION', { from: d.status, action: 'authorization' });
        const ok = b.decision === 'authorized';
        if (ok && !b.hcAuthorizationRef)
          m4Fail('M4_MISSING_FIELD', { field: 'hcAuthorizationRef' });
        Object.assign(d, {
          status: ok ? 'authorized' : 'refused',
          hcAuthorizationRef: b.hcAuthorizationRef ?? null,
          authorizedAt: ok ? iso(b.decidedAt) : null,
        });
        await this.store.update(tctx, 'm4Destruction', d);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: ref(id),
          after: { status: d.status, hcAuthorizationRef: d.hcAuthorizationRef },
          metadata: { attachmentId: b.attachmentId },
        });
        if (ok) {
          await publish(this.p, tctx, supplyDestructionAuthorized, {
            destructionId: id,
            occurredAt: nowIso(this.p.clock),
            actorId: tctx.actor.id,
          });
        }
        return d;
      },
    );
    return this.view(row);
  }

  /** `POST /rsd/destructions/{id}/perform` : autorisation exigée ; témoins qualifiés. */
  async perform(ctx: RequestContext, id: UUID, raw: unknown) {
    const b = parseM4Input(m4DestructionPerformBodySchema, raw);
    await this.p.authz.assert(ctx, 'm4.destruction.request', { entity: ref(id) });
    const d0 = await mustGet(this.store, 'm4Destruction', id);
    if (!d0.authorizedAt || !['authorized', 'scheduled'].includes(d0.status)) {
      m4Fail('M4_DESTRUCTION_NOT_AUTHORIZED', { status: d0.status });
    }
    const at = iso(b.performedAt);
    if (d0.mode === 'onsite') {
      if (!b.witness2PersonId) m4Fail('M4_WITNESS_NOT_QUALIFIED', { reason: 'two_witnesses' });
      const w1 = await this.roles(b.witness1PersonId as UUID, at);
      const w2 = await this.roles(b.witness2PersonId as UUID, at);
      if (![...w1, ...w2].some((r) => WITNESS_ROLES.includes(r))) {
        m4Fail('M4_WITNESS_NOT_QUALIFIED', { required: WITNESS_ROLES });
      }
    } else {
      const qp = await this.roles(b.qpPresentPersonId as UUID | undefined, at);
      if (!qp.some((r) => QP_ROLES.includes(r))) {
        m4Fail('M4_WITNESS_NOT_QUALIFIED', { required: QP_ROLES, role: 'qp_present' });
      }
    }
    const row = await write(this.p, ctx, null, undefined, async (tctx) => {
      const d = await mustGet(this.store, 'm4Destruction', id, tctx);
      Object.assign(d, {
        status: 'performed',
        performedAt: at,
        performerPersonId: b.performerPersonId,
        witness1PersonId: b.witness1PersonId,
        witness2PersonId: b.witness2PersonId ?? null,
        vendorWitnessName: b.vendorWitnessRole ?? null,
        qpPresentPersonId: b.qpPresentPersonId ?? null,
      });
      await this.store.update(tctx, 'm4Destruction', d);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: ref(id),
        after: { status: 'performed', performedAt: at },
      });
      // Déclaration « immédiate » (défaut 24 h, REQ-M4-057).
      await scheduleDeadline(this.p, tctx, 'M4_RSD_DESTRUCTION_DECLARATION', ref(id), at);
      return d;
    });
    return this.view(row);
  }

  /**
   * `POST /rsd/destructions/{id}/declaration` : déclaration commune signée (`witnessed`) ; la
   * signature manuscrite numérisée est exigée en plus (QO-33) ; consignation au registre.
   */
  async declaration(ctx: RequestContext, id: UUID, raw: unknown, wetInkAttachmentId?: UUID) {
    const b = parseM4Input(m4DestructionDeclarationBodySchema, raw);
    if ((await this.p.flags.bool('RSD_WET_INK_DESTRUCTION')) && !wetInkAttachmentId) {
      m4Fail('M4_MISSING_FIELD', { field: 'wetInkAttachmentId' });
    }
    const row = await write(
      this.p,
      ctx,
      'm4.destruction.witness',
      { entity: ref(id) },
      async (tctx) => {
        const d = await mustGet(this.store, 'm4Destruction', id, tctx);
        if (d.status !== 'performed')
          m4Fail('M4_INVALID_TRANSITION', { from: d.status, action: 'declaration' });
        await consumeSignature(this.p, tctx, b.esign, 'witnessed', {
          entity: ref(id),
          snapshot: this.snapshot(d, 'declaration', { docVersionId: b.declarationDocVersionId }),
        });
        Object.assign(d, {
          status: 'recorded',
          declarationDocVersionId: b.declarationDocVersionId,
          wetInkAttachmentId: wetInkAttachmentId ?? null,
        });
        await this.store.update(tctx, 'm4Destruction', d);
        await meetDeadlines(this.p, tctx, ref(id), 'M4_RSD_DESTRUCTION_DECLARATION', {
          kind: 'document_signed',
          ref: `destruction:${id}:declaration`,
          documentId: b.declarationDocVersionId as UUID,
        });
        await audit(this.p, tctx, {
          action: 'sign',
          entity: ref(id),
          after: { status: 'recorded' },
        });
        const lines = await this.store.find('m4DestructionLine', { destructionId: id }, tctx);
        await publish(this.p, tctx, supplyDestructionRecorded, {
          destructionId: id,
          lines: lines.map((l) => ({ lotId: l.lotId, qtyUnits: l.qtyUnits })),
        });
        return d;
      },
    );
    return this.view(row);
  }

  /** Quantités détruites (consignées) par lot pour un rappel (réconciliation, M4-09). */
  async destroyedByLot(recallId: UUID, tctx?: TxRequestContext): Promise<Map<UUID, number>> {
    const out = new Map<UUID, number>();
    for (const l of await this.store.find('m4DestructionLine', { recallId }, tctx)) {
      const d = await this.store.get('m4Destruction', l.destructionId, tctx);
      if (d?.status === 'recorded') out.set(l.lotId, (out.get(l.lotId) ?? 0) + l.qtyUnits);
    }
    return out;
  }
}
