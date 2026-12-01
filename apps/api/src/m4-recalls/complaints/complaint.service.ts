/**
 * Plaintes qualité (lot M4-05 ; M4 §3.1 A, §3.2 « Plainte ») : réception (jour 0 = `receivedAt`,
 * y compris chez un mandataire), triage, transfert à M1 d'une réaction indésirable avec le même
 * jour 0 (REQ-M4-019), avis et réponse du concédant, CAPA, clôture signée par le responsable AQ
 * (REQ-M4-016, -017). Les champs PII (plaignant, description libre) sont chiffrés au repos et
 * masqués à la lecture sans la permission `m4.complaint.unmask_pii` (REQ-M4-070).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EsignProof,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  m4ComplaintCloseBodySchema,
  m4ComplaintCreateBodySchema,
  type m4ComplaintSchema,
  m4ComplaintTriageBodySchema,
  m4LicensorNoticeBodySchema,
  m4LicensorResponseBodySchema,
  supplyComplaintAdverseEventDetected,
  supplyComplaintClosed,
  supplyComplaintLicensorNotified,
  supplyComplaintReceived,
  supplyComplaintTriaged,
} from '@biovigil/contracts/m4';
import type { z } from 'zod';
import { meetDeadlines, openDeadlines, scheduleDeadline } from '../common/deadlines.js';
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
import type { ComplaintRow } from '../store/model.js';
import { mustGet, type M4Store } from '../store/store.js';

/** Vue d'une plainte (`m4ComplaintSchema`). */
export type ComplaintView = z.infer<typeof m4ComplaintSchema>;

/** Statuts depuis lesquels une transition est permise (§3.2). */
const TRANSITIONS: Record<string, string[]> = {
  triage: ['received'],
  investigate: ['triaged'],
  licensor_response: ['investigating'],
  hha: ['investigating', 'licensor_responded'],
  capa: ['licensor_responded', 'under_hha'],
  close: ['capa'],
  cancel: ['received', 'triaged', 'investigating', 'licensor_responded', 'under_hha', 'capa'],
};

/** Délai au-delà duquel une saisie antérieure exige un motif (audit, §12). */
const BACKDATE_TOLERANCE_MS = 24 * 3600 * 1000;

const entity = (id: UUID) => m4Ref('complaint', id);

/** Instantané signé à la clôture (sans PII). */
function closureSnapshot(c: ComplaintRow, capaRef: string | null, rootCause: string | null) {
  return {
    id: c.id,
    number: c.number,
    status: c.status,
    receivedAt: c.receivedAt,
    category: c.category,
    hasAdverseEvent: c.hasAdverseEvent,
    m1CaseId: c.m1CaseId,
    rootCause,
    capaRef,
  };
}

/** Crochet appelé quand le triage signale une substance désignée (incident RSD lié, §3.1 A-2). */
export type RsdComplaintHook = (
  tctx: TxRequestContext,
  complaint: ComplaintRow,
) => Promise<UUID | undefined>;

/** Service des plaintes qualité. */
export class ComplaintService {
  /** Crochet d'ouverture d'un incident RSD lié (branché par M4-14). */
  rsdHook: RsdComplaintHook | undefined;

  constructor(
    private readonly p: M4Platform,
    private readonly store: M4Store,
    private readonly numbers: M4NumberAllocator,
  ) {}

  private async encrypt(id: UUID, value: string | undefined): Promise<string | null> {
    if (value === undefined) return null;
    const bytes = await this.p.pii.encrypt(entity(id), value);
    return Buffer.from(bytes).toString('base64');
  }

  private async decrypt(ctx: RequestContext, id: UUID, value: string | null) {
    if (value === null) return null;
    return this.p.pii.decrypt(ctx, entity(id), Buffer.from(value, 'base64'), 'display_unmasked');
  }

  /** Vue d'une plainte ; PII masquée sauf permission de démasquer. */
  async view(ctx: RequestContext, row: ComplaintRow): Promise<ComplaintView> {
    let unmask = await this.p.authz.can(ctx, 'm4.complaint.unmask_pii', {
      entity: entity(row.id),
    });
    // Le déchiffrement à l'écran exige aussi `core.pii.unmask` (motif, M0 §4.1) : sans elle, la vue
    // reste masquée au lieu d'échouer (pile réelle, INT-FINAL).
    let description: string | null = null;
    if (unmask) {
      try {
        description = await this.decrypt(ctx, row.id, row.description);
      } catch (error) {
        if (!(error instanceof BiovigilError) || error.code !== 'FORBIDDEN') throw error;
        unmask = false;
      }
    }
    return {
      id: row.id,
      number: row.number,
      receivedAt: row.receivedAt,
      channel: row.channel as ComplaintView['channel'],
      reporterType: row.reporterType as ComplaintView['reporterType'],
      reporterName: unmask ? await this.decrypt(ctx, row.id, row.reporterName) : null,
      reporterContact: unmask ? await this.decrypt(ctx, row.id, row.reporterContact) : null,
      description: unmask ? description : null,
      piiMasked: !unmask,
      productPresentationId: row.productPresentationId,
      lotId: row.lotId,
      category: row.category as ComplaintView['category'],
      hasAdverseEvent: row.hasAdverseEvent,
      m1CaseId: row.m1CaseId,
      rsdRelevant: row.rsdRelevant,
      rsdIncidentId: row.rsdIncidentId,
      critical: row.critical,
      licensorPartnerId: row.licensorPartnerId,
      licensorNotifiedAt: row.licensorNotifiedAt,
      licensorReference: row.licensorReference,
      rootCause: row.rootCause,
      capaRef: row.capaRef,
      hhaId: row.hhaId,
      status: row.status as ComplaintView['status'],
      closedAt: row.closedAt,
      retentionUntil: row.retentionUntil,
      deadlines: await this.p.deadlines.listForEntity(entity(row.id)),
    };
  }

  async get(ctx: RequestContext, id: UUID): Promise<ComplaintView> {
    await this.p.authz.assert(ctx, 'm4.complaint.read');
    return this.view(ctx, await mustGet(this.store, 'm4Complaint', id));
  }

  async list(ctx: RequestContext, filter: { status?: string } = {}): Promise<ComplaintView[]> {
    await this.p.authz.assert(ctx, 'm4.complaint.read');
    const rows = await this.store.find(
      'm4Complaint',
      filter.status ? { status: filter.status } : {},
    );
    return Promise.all(rows.filter((r) => !r.deletedAt).map((r) => this.view(ctx, r)));
  }

  private assertFrom(row: ComplaintRow, action: string): void {
    if (!TRANSITIONS[action]?.includes(row.status)) {
      m4Fail('M4_INVALID_TRANSITION', { entity: 'complaint', from: row.status, action });
    }
  }

  /** Crée la plainte dans une transaction déjà ouverte (réception ou alerte de M1). */
  async createInTx(
    tctx: TxRequestContext,
    raw: z.infer<typeof m4ComplaintCreateBodySchema> & { m1CaseId?: UUID },
  ): Promise<ComplaintRow> {
    const now = this.p.clock.now();
    const receivedAt = iso(raw.receivedAt);
    if (Date.parse(receivedAt) > now.getTime()) {
      m4Fail('M4_KNOWLEDGE_AFTER_CREATION', { field: 'receivedAt' });
    }
    if (now.getTime() - Date.parse(receivedAt) > BACKDATE_TOLERANCE_MS && !raw.backdatedReason) {
      m4Fail('M4_BACKDATED_REASON_REQUIRED', { field: 'receivedAt' });
    }
    const id = newId(this.p.clock);
    const row: ComplaintRow = {
      id,
      number: await this.numbers.next(tctx, 'PQ', torontoYear(receivedAt)),
      receivedAt,
      channel: raw.channel,
      reporterType: raw.reporterType,
      reporterName: await this.encrypt(id, raw.reporterName),
      reporterContact: await this.encrypt(id, raw.reporterContact),
      productPresentationId: raw.productPresentationId,
      lotId: raw.lotId ?? null,
      category: raw.category,
      description: (await this.encrypt(id, raw.description)) as string,
      hasAdverseEvent: raw.hasAdverseEvent,
      m1CaseId: raw.m1CaseId ?? null,
      rsdRelevant: false,
      rsdIncidentId: null,
      critical: false,
      licensorPartnerId: raw.licensorPartnerId ?? null,
      licensorNotifiedAt: null,
      licensorReference: null,
      qcResponsiblePersonId: null,
      qcForwardedAt: null,
      rootCause: null,
      capaRef: null,
      hhaId: null,
      status: 'received',
      closedAt: null,
      closureDocVersionId: null,
      retentionUntil: null,
      aeHandoffAt: null,
      createdAt: now.toISOString(),
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'm4Complaint', row);
    await audit(this.p, tctx, {
      action: 'create',
      entity: entity(id),
      after: {
        number: row.number,
        receivedAt,
        channel: row.channel,
        category: row.category,
        hasAdverseEvent: row.hasAdverseEvent,
      },
      ...(raw.backdatedReason ? { reason: raw.backdatedReason } : {}),
    });
    await scheduleDeadline(this.p, tctx, 'M4_COMPLAINT_TRIAGE_1BD', entity(id), receivedAt);
    await scheduleDeadline(this.p, tctx, 'M4_COMPLAINT_INVESTIGATION_30D', entity(id), receivedAt);
    await publish(this.p, tctx, supplyComplaintReceived, {
      complaintId: id,
      number: row.number,
      receivedAt,
      productPresentationId: row.productPresentationId,
      ...(row.lotId ? { lotId: row.lotId } : {}),
    });
    if (row.hasAdverseEvent) await this.handOffToM1(tctx, row);
    return row;
  }

  /** `POST /complaints`. */
  async create(ctx: RequestContext, raw: unknown): Promise<ComplaintView> {
    const body = parseM4Input(m4ComplaintCreateBodySchema, raw);
    const row = await write(this.p, ctx, 'm4.complaint.create', undefined, (tctx) =>
      this.createInTx(tctx, body),
    );
    return this.view(ctx, row);
  }

  /**
   * Transfert à M1 (REQ-M4-019) : `supply.complaint.adverse_event_detected` avec le jour 0 de la
   * plainte, sans PII ; échéance SOP de 1 jour (preuve : `m1CaseId` renseigné).
   */
  private async handOffToM1(tctx: TxRequestContext, row: ComplaintRow): Promise<void> {
    if (row.aeHandoffAt || row.m1CaseId) return;
    await publish(this.p, tctx, supplyComplaintAdverseEventDetected, {
      complaintId: row.id,
      number: row.number,
      receivedAt: row.receivedAt,
      productPresentationId: row.productPresentationId,
      ...(row.lotId ? { lotId: row.lotId } : {}),
    });
    await scheduleDeadline(
      this.p,
      tctx,
      'M4_COMPLAINT_AE_HANDOFF_1D',
      entity(row.id),
      row.receivedAt,
    );
    row.aeHandoffAt = nowIso(this.p.clock);
    await this.store.update(tctx, 'm4Complaint', row);
    await audit(this.p, tctx, {
      action: 'status_change',
      entity: entity(row.id),
      after: { aeHandoffAt: row.aeHandoffAt },
      metadata: { handoff: 'm1' },
    });
  }

  /** `POST /complaints/{id}/triage`. */
  async triage(ctx: RequestContext, id: UUID, raw: unknown): Promise<ComplaintView> {
    const body = parseM4Input(m4ComplaintTriageBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.complaint.triage',
      { entity: entity(id) },
      async (tctx) => {
        const c = await mustGet(this.store, 'm4Complaint', id, tctx);
        this.assertFrom(c, 'triage');
        const before = { status: c.status, category: c.category };
        Object.assign(c, {
          category: body.category,
          hasAdverseEvent: body.hasAdverseEvent,
          rsdRelevant: body.rsdRelevant,
          critical: body.critical,
          status: 'triaged',
        });
        await this.store.update(tctx, 'm4Complaint', c);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: entity(id),
          before,
          after: { status: 'triaged', ...body },
        });
        await meetDeadlines(this.p, tctx, entity(id), 'M4_COMPLAINT_TRIAGE_1BD', {
          kind: 'entity_state',
          ref: `complaint:${id}:triaged`,
        });
        await publish(this.p, tctx, supplyComplaintTriaged, {
          complaintId: id,
          occurredAt: nowIso(this.p.clock),
          actorId: tctx.actor.id,
        });
        if (c.hasAdverseEvent) await this.handOffToM1(tctx, c);
        if (c.rsdRelevant && !c.rsdIncidentId && this.rsdHook) {
          const incidentId = await this.rsdHook(tctx, c);
          if (incidentId) {
            c.rsdIncidentId = incidentId;
            await this.store.update(tctx, 'm4Complaint', c);
          }
        }
        return c;
      },
    );
    return this.view(ctx, row);
  }

  /** Lien du cas M1 créé depuis la plainte (`icsr.case.created`, `sourceRef` = plainte). */
  async linkM1Case(tctx: TxRequestContext, complaintId: UUID, caseId: UUID): Promise<void> {
    const c = await this.store.get('m4Complaint', complaintId, tctx);
    if (!c || c.m1CaseId) return;
    c.m1CaseId = caseId;
    await this.store.update(tctx, 'm4Complaint', c);
    await audit(this.p, tctx, {
      action: 'link',
      entity: entity(complaintId),
      after: { m1CaseId: caseId },
    });
    await meetDeadlines(this.p, tctx, entity(complaintId), 'M4_COMPLAINT_AE_HANDOFF_1D', {
      kind: 'entity_state',
      ref: `icsr_case:${caseId}`,
    });
  }

  /** `POST /complaints/{id}/licensor-notice` : ouvre l'enquête (§3.2 triaged → investigating). */
  async licensorNotice(ctx: RequestContext, id: UUID, raw: unknown): Promise<ComplaintView> {
    const body = parseM4Input(m4LicensorNoticeBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.complaint.notify_licensor',
      { entity: entity(id) },
      async (tctx) => {
        const c = await mustGet(this.store, 'm4Complaint', id, tctx);
        if (c.status === 'triaged') c.status = 'investigating';
        else if (c.status !== 'investigating') {
          m4Fail('M4_INVALID_TRANSITION', { from: c.status, action: 'licensor_notice' });
        }
        c.licensorPartnerId = body.licensorPartnerId;
        c.licensorNotifiedAt = iso(body.notifiedAt);
        await this.store.update(tctx, 'm4Complaint', c);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: entity(id),
          after: { status: c.status, licensorNotifiedAt: c.licensorNotifiedAt },
          metadata: { attachmentId: body.attachmentId },
        });
        await publish(this.p, tctx, supplyComplaintLicensorNotified, {
          complaintId: id,
          occurredAt: nowIso(this.p.clock),
          actorId: tctx.actor.id,
        });
        return c;
      },
    );
    return this.view(ctx, row);
  }

  /** `POST /complaints/{id}/licensor-response` (pièce jointe obligatoire). */
  async licensorResponse(ctx: RequestContext, id: UUID, raw: unknown): Promise<ComplaintView> {
    const body = parseM4Input(m4LicensorResponseBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.complaint.notify_licensor',
      { entity: entity(id) },
      async (tctx) => {
        const c = await mustGet(this.store, 'm4Complaint', id, tctx);
        this.assertFrom(c, 'licensor_response');
        c.status = 'licensor_responded';
        c.licensorReference = body.licensorReference ?? c.licensorReference;
        if (body.rootCause) c.rootCause = body.rootCause;
        await this.store.update(tctx, 'm4Complaint', c);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: entity(id),
          after: { status: c.status },
          metadata: { attachmentId: body.attachmentId },
        });
        return c;
      },
    );
    return this.view(ctx, row);
  }

  /** Rattache une ERS (investigating/licensor_responded → under_hha). */
  async attachHha(tctx: TxRequestContext, id: UUID, hhaId: UUID): Promise<void> {
    const c = await mustGet(this.store, 'm4Complaint', id, tctx);
    this.assertFrom(c, 'hha');
    c.status = 'under_hha';
    c.hhaId = hhaId;
    await this.store.update(tctx, 'm4Complaint', c);
    await audit(this.p, tctx, { action: 'status_change', entity: entity(id), after: { hhaId } });
  }

  /** Définit la CAPA (cause fondamentale obligatoire) : → `capa`. */
  async defineCapa(
    ctx: RequestContext,
    id: UUID,
    input: { rootCause: string; capaRef: string },
  ): Promise<ComplaintView> {
    if (!input.rootCause?.trim()) m4Fail('M4_MISSING_FIELD', { field: 'rootCause' });
    const row = await write(
      this.p,
      ctx,
      'm4.complaint.notify_licensor',
      { entity: entity(id) },
      async (tctx) => {
        const c = await mustGet(this.store, 'm4Complaint', id, tctx);
        this.assertFrom(c, 'capa');
        Object.assign(c, { status: 'capa', rootCause: input.rootCause, capaRef: input.capaRef });
        await this.store.update(tctx, 'm4Complaint', c);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: entity(id),
          after: { status: 'capa', capaRef: input.capaRef },
        });
        await meetDeadlines(this.p, tctx, entity(id), 'M4_COMPLAINT_INVESTIGATION_30D', {
          kind: 'entity_state',
          ref: `complaint:${id}:capa`,
        });
        return c;
      },
    );
    return this.view(ctx, row);
  }

  /** Défi de signature de la clôture (instantané calculé côté serveur). */
  async closeChallenge(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm4.complaint.close', { entity: entity(id) });
    const c = await mustGet(this.store, 'm4Complaint', id);
    return signatureChallenge(
      this.p,
      ctx,
      entity(id),
      closureSnapshot(c, c.capaRef, c.rootCause),
      'approved',
    );
  }

  /** `POST /complaints/{id}/close` : signature `approved` du responsable AQ. */
  async close(ctx: RequestContext, id: UUID, raw: unknown): Promise<ComplaintView> {
    const body = parseM4Input(m4ComplaintCloseBodySchema, raw);
    const row = await write(
      this.p,
      ctx,
      'm4.complaint.close',
      { entity: entity(id) },
      async (tctx) => {
        const c = await mustGet(this.store, 'm4Complaint', id, tctx);
        this.assertFrom(c, 'close');
        await consumeSignature(this.p, tctx, body.esign as EsignProof, 'approved', {
          entity: entity(id),
          snapshot: closureSnapshot(c, c.capaRef, c.rootCause),
        });
        Object.assign(c, {
          status: 'closed',
          closedAt: nowIso(this.p.clock),
          capaRef: body.capaRef ?? c.capaRef,
          rootCause: body.rootCause ?? c.rootCause,
        });
        await this.store.update(tctx, 'm4Complaint', c);
        await audit(this.p, tctx, {
          action: 'sign',
          entity: entity(id),
          after: { status: 'closed', capaRef: c.capaRef },
        });
        await publish(this.p, tctx, supplyComplaintClosed, {
          complaintId: id,
          ...(c.capaRef ? { capaRef: c.capaRef } : {}),
        });
        return c;
      },
    );
    return this.view(ctx, row);
  }

  /** Annulation (doublon) : raison obligatoire, jamais de suppression. */
  async cancel(ctx: RequestContext, id: UUID, reason: string): Promise<ComplaintView> {
    if (!reason?.trim()) m4Fail('M4_MISSING_FIELD', { field: 'reason' });
    const row = await write(
      this.p,
      ctx,
      'm4.complaint.triage',
      { entity: entity(id) },
      async (tctx) => {
        const c = await mustGet(this.store, 'm4Complaint', id, tctx);
        this.assertFrom(c, 'cancel');
        const from = c.status;
        c.status = 'cancelled';
        await this.store.update(tctx, 'm4Complaint', c);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: entity(id),
          before: { status: from },
          after: { status: 'cancelled' },
          reason,
        });
        return c;
      },
    );
    return this.view(ctx, row);
  }

  /** Échéances ouvertes (prochaine action, tableau de bord). */
  openDeadlines(id: UUID) {
    return openDeadlines(this.p, entity(id));
  }
}
