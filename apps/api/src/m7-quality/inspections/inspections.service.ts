/**
 * Inspections BPV et demandes de l'inspecteur (M7-21, spec §3.5 ; REQ-M7-032, REQ-M7-033).
 *
 * - Inspection : `announced` → `in_progress` → `exit_notice_received` → `responded` → `closed` ;
 *   inspecteurs (renseignements professionnels) chiffrés et masqués. À l'avis de fin, l'échéance
 *   de réponse `M7_INSPECTION_RESPONSE` est fixée au délai de la lettre (`responseDueAt`) ou, à
 *   défaut, à 15 jours (prudent, interne) ; la réponse transmise par M6
 *   (`responseSentSubmissionId`) la marque `met`.
 * - Demande de l'inspecteur : échéance de 72 h (`M7_INSPECTOR_REQUEST`, rappels +4 h et +24 h),
 *   marquée `met` quand la demande est fournie.
 * - Observation : risque 1, 2 ou 3 et catégorie GUI-0063 ; chaque observation reçoit une CAPA
 *   (risque 1 : plan en 5 jours) ; `inspection.observation.recorded`.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  M7_INSPECTION_RESPONSE_DEFAULT_DAYS,
  M7_INSPECTOR_REQUEST_HOURS,
  inspectionObservationRecorded,
  m7InspectionBodySchema,
  m7InspectorRequestBodySchema,
  m7InspectorRequestProvideBodySchema,
  m7ObservationBodySchema,
  type M7InspectionStatus,
} from '@biovigil/contracts/m7';
import type { CapaService } from '../capa/capa.service.js';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import {
  addDays,
  assertTransition,
  isoOrNull,
  meetRule,
  scheduleRule,
  type StateMachine,
} from '../common/records.js';
import type { M7Store } from '../store/store.js';
import { z } from 'zod';

const MASKED = { masked: true as const };

/** Transitions du §3.5. */
export const INSPECTION_MACHINE: StateMachine<M7InspectionStatus> = {
  announced: ['in_progress'],
  in_progress: ['exit_notice_received'],
  exit_notice_received: ['responded'],
  responded: ['closed'],
  closed: [],
};

interface InspectionRow extends Record<string, unknown> {
  id: string;
  authority: string;
  announcedAt: Date | null;
  startAt: Date | null;
  endAt: Date | null;
  inspectors: Uint8Array | null;
  exitNoticeVersionId: string | null;
  rating: string | null;
  responseDueAt: Date | null;
  responseSentSubmissionId: string | null;
  status: M7InspectionStatus;
}

interface RequestRow extends Record<string, unknown> {
  id: string;
  inspectionId: string;
  requestedAt: Date;
  description: string;
  assigneeId: string;
  dueAt: Date;
  providedAt: Date | null;
  providedRefs: string[];
}

interface ObservationRow extends Record<string, unknown> {
  id: string;
  inspectionId: string;
  number: string;
  riskLevel: number;
  upgraded: boolean;
  repeat: boolean;
  category: string;
  text: string;
  responseText: string | null;
  capaIds: string[];
}

const patchSchema = m7InspectionBodySchema
  .partial()
  .extend({
    status: z
      .enum(['announced', 'in_progress', 'exit_notice_received', 'responded', 'closed'])
      .optional(),
    exitNoticeVersionId: z.string().uuid().optional(),
    rating: z.enum(['C', 'NC']).optional(),
    responseSentSubmissionId: z.string().uuid().optional(),
  })
  .strict();

/** Vue : les inspecteurs (renseignements professionnels chiffrés) sont masqués. */
function view(r: InspectionRow) {
  return {
    id: r.id,
    authority: r.authority,
    announcedAt: isoOrNull(r.announcedAt),
    startAt: isoOrNull(r.startAt),
    endAt: isoOrNull(r.endAt),
    inspectors: r.inspectors ? [{ name: MASKED, title: MASKED }] : [],
    exitNoticeVersionId: r.exitNoticeVersionId,
    rating: r.rating,
    responseDueAt: isoOrNull(r.responseDueAt),
    responseSentSubmissionId: r.responseSentSubmissionId,
    status: r.status,
  };
}

const requestView = (r: RequestRow) => ({
  id: r.id,
  inspectionId: r.inspectionId,
  requestedAt: iso(r.requestedAt),
  description: r.description,
  assigneeId: r.assigneeId,
  dueAt: iso(r.dueAt),
  providedAt: isoOrNull(r.providedAt),
  providedRefs: [...r.providedRefs],
});

const observationView = (r: ObservationRow) => ({ ...r, capaIds: [...r.capaIds] });

/** Service des inspections. */
export class InspectionsService {
  /** Sous-ressource `/inspections/:id/requests`. */
  readonly requests = {
    list: (ctx: RequestContext, id: string) => this.listRequests(ctx, id),
    create: (ctx: RequestContext, id: string, raw: unknown) => this.createRequest(ctx, id, raw),
  };

  /** Sous-ressource `/inspections/:id/observations`. */
  readonly observations = {
    list: (ctx: RequestContext, id: string) => this.listObservations(ctx, id),
    create: (ctx: RequestContext, id: string, raw: unknown) => this.createObservation(ctx, id, raw),
  };

  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly capas: CapaService,
  ) {}

  async require(id: string): Promise<InspectionRow> {
    const r = await this.store.get<InspectionRow>('m7InspectionEvent', id);
    if (!r) m7Fail('not_found', { entity: 'inspection' });
    return r;
  }

  private v(r: InspectionRow) {
    return view(r);
  }

  async list(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm7.inspection.manage');
    const rows = await this.store.list<InspectionRow>('m7InspectionEvent');
    return { items: rows.map((r) => this.v(r)), nextCursor: null };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.inspection.manage');
    return this.v(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7InspectionBodySchema, raw);
    const id = newId(this.p.clock);
    const inspectors = body.inspectors.length
      ? await this.p.pii.encrypt(m7Ref('inspection', id), JSON.stringify(body.inspectors))
      : null;
    return write(this.p, ctx, 'm7.inspection.manage', async (tctx) => {
      const row = await this.store.insert<InspectionRow>(tctx, 'm7InspectionEvent', {
        id,
        authority: body.authority,
        announcedAt: body.announcedAt ? new Date(body.announcedAt) : this.p.clock.now(),
        startAt: body.startAt ? new Date(body.startAt) : null,
        endAt: body.endAt ? new Date(body.endAt) : null,
        inspectors,
        exitNoticeVersionId: null,
        rating: null,
        responseDueAt: body.responseDueAt ? new Date(body.responseDueAt) : null,
        responseSentSubmissionId: null,
        status: 'announced',
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('inspection', id),
        after: { authority: row.authority, status: row.status, inspectors: body.inspectors.length },
      });
      return this.v(row);
    });
  }

  /** `PATCH /inspections/:id` : déroulement (§3.5), avis de fin, réponse transmise. */
  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(patchSchema, raw);
    const cur = await this.require(id);
    const to = body.status ?? cur.status;
    if (to !== cur.status) assertTransition(INSPECTION_MACHINE, cur.status, to);
    if (to === 'responded' && !(body.responseSentSubmissionId ?? cur.responseSentSubmissionId)) {
      m7Fail('invalid_input', { field: 'responseSentSubmissionId' });
    }
    if (to === 'closed') {
      const obs = await this.store.list<ObservationRow>('m7InspectionObservation', {
        inspectionId: id,
      });
      for (const o of obs) {
        for (const c of o.capaIds) {
          const capa = await this.store.get<{ status: string }>('m7Capa', c);
          if (capa?.status !== 'closed') m7Fail('capa_open', { observation: o.number });
        }
      }
    }
    return write(this.p, ctx, 'm7.inspection.manage', async (tctx) => {
      const now = this.p.clock.now();
      const ref = m7Ref('inspection', id);
      const patch: Partial<InspectionRow> = {
        status: to,
        ...(body.startAt ? { startAt: new Date(body.startAt) } : {}),
        ...(body.endAt ? { endAt: new Date(body.endAt) } : {}),
        ...(body.exitNoticeVersionId ? { exitNoticeVersionId: body.exitNoticeVersionId } : {}),
        ...(body.rating ? { rating: body.rating } : {}),
        ...(body.responseSentSubmissionId
          ? { responseSentSubmissionId: body.responseSentSubmissionId }
          : {}),
        ...(to === 'in_progress' && !cur.startAt ? { startAt: now } : {}),
      };
      if (to === 'exit_notice_received' && cur.status !== to) {
        const due = body.responseDueAt
          ? new Date(body.responseDueAt)
          : (cur.responseDueAt ?? addDays(now, M7_INSPECTION_RESPONSE_DEFAULT_DAYS));
        patch.responseDueAt = due;
        patch.endAt = patch.endAt ?? cur.endAt ?? now;
        await scheduleRule(this.p, tctx, 'M7_INSPECTION_RESPONSE', ref, now, {
          dueAt: due,
          owner: { role: 'pv_head' },
          note: body.responseDueAt ? 'délai de la lettre' : 'défaut prudent de 15 jours (interne)',
        });
      }
      const next = await this.store.update<InspectionRow>(tctx, 'm7InspectionEvent', id, patch);
      await audit(this.p, tctx, {
        action: to !== cur.status ? 'status_change' : 'update',
        entity: ref,
        before: { status: cur.status, rating: cur.rating },
        after: { status: to, rating: next.rating, responseDueAt: isoOrNull(next.responseDueAt) },
        reason:
          to !== cur.status ? `inspection : ${cur.status} → ${to}` : 'mise à jour de l’inspection',
      });
      if (to === 'responded' && next.responseSentSubmissionId) {
        await meetRule(this.p, tctx, ref, 'M7_INSPECTION_RESPONSE', {
          kind: 'submission_ack',
          ref: `submission:${next.responseSentSubmissionId}`,
        });
      }
      return this.v(next);
    });
  }

  async listRequests(ctx: RequestContext, inspectionId: string) {
    await this.p.authz.assert(ctx, 'm7.inspection.manage');
    await this.require(inspectionId);
    const rows = await this.store.list<RequestRow>('m7InspectorRequest', { inspectionId });
    return {
      items: rows
        .sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime())
        .map(requestView),
      nextCursor: null,
    };
  }

  /** Demande de l'inspecteur : échéance de 72 h (`M7_INSPECTOR_REQUEST`). */
  async createRequest(ctx: RequestContext, inspectionId: string, raw: unknown) {
    const body = parseM7Input(m7InspectorRequestBodySchema, raw);
    const insp = await this.require(inspectionId);
    if (insp.status !== 'in_progress' && insp.status !== 'announced') {
      m7Fail('invalid_transition', { from: insp.status, to: 'request' });
    }
    const requestedAt = new Date(body.requestedAt);
    return write(this.p, ctx, 'm7.inspection.manage', async (tctx) => {
      const id = newId(this.p.clock);
      const ref = m7Ref('inspector_request', id);
      const dl = await scheduleRule(this.p, tctx, 'M7_INSPECTOR_REQUEST', ref, requestedAt, {
        owner: { userId: body.assigneeId },
      });
      const row = await this.store.insert<RequestRow>(tctx, 'm7InspectorRequest', {
        id,
        inspectionId,
        requestedAt,
        description: body.description,
        assigneeId: body.assigneeId,
        dueAt: new Date(
          Math.min(
            new Date(dl.dueAt).getTime(),
            requestedAt.getTime() + M7_INSPECTOR_REQUEST_HOURS * 3_600_000,
          ),
        ),
        providedAt: null,
        providedRefs: [],
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref,
        after: { inspectionId, dueAt: iso(row.dueAt) },
      });
      return requestView(row);
    });
  }

  /** `POST /inspector-requests/:id/provide`. */
  async provide(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7InspectorRequestProvideBodySchema, raw);
    const cur = await this.store.get<RequestRow>('m7InspectorRequest', id);
    if (!cur) m7Fail('not_found', { entity: 'inspector_request' });
    if (cur.providedAt) m7Fail('invalid_transition', { provided: true });
    return write(this.p, ctx, 'm7.inspection.manage', async (tctx) => {
      const now = this.p.clock.now();
      const next = await this.store.update<RequestRow>(tctx, 'm7InspectorRequest', id, {
        providedAt: now,
        providedRefs: body.providedRefs,
      });
      const ref = m7Ref('inspector_request', id);
      await audit(this.p, tctx, {
        action: 'update',
        entity: ref,
        before: { providedAt: null },
        after: { providedAt: iso(now), providedRefs: body.providedRefs },
        reason: 'demande de l’inspecteur fournie',
      });
      await meetRule(this.p, tctx, ref, 'M7_INSPECTOR_REQUEST', {
        kind: 'entity_state',
        ref: `inspector_request:${id}:provided`,
      });
      return requestView(next);
    });
  }

  async listObservations(ctx: RequestContext, inspectionId: string) {
    await this.p.authz.assert(ctx, 'm7.inspection.manage');
    await this.require(inspectionId);
    return {
      items: (
        await this.store.list<ObservationRow>('m7InspectionObservation', { inspectionId })
      ).map(observationView),
      nextCursor: null,
    };
  }

  /** Observation ; chaque observation reçoit une CAPA (REQ-M7-032). */
  async createObservation(ctx: RequestContext, inspectionId: string, raw: unknown) {
    const body = parseM7Input(m7ObservationBodySchema, raw);
    const insp = await this.require(inspectionId);
    if (insp.status === 'announced' || insp.status === 'closed') {
      m7Fail('invalid_transition', { from: insp.status, to: 'observation' });
    }
    const id = newId(this.p.clock);
    const capa = await this.capas.create(ctx, {
      sourceType: 'inspection',
      sourceId: inspectionId,
      gvpRiskLevel: body.riskLevel,
      actionType: 'corrective',
      description: `Observation ${body.number} (risque ${body.riskLevel}, ${body.category})`,
      ownerId: ctx.actor.id,
      dueAt: iso(addDays(this.p.clock.now(), body.riskLevel === 1 ? 5 : 30)),
      effectivenessCriteria: 'Observation non répétée à la prochaine inspection.',
    });
    return write(this.p, ctx, 'm7.inspection.manage', async (tctx) => {
      const row = await this.store.insert<ObservationRow>(tctx, 'm7InspectionObservation', {
        id,
        inspectionId,
        number: body.number,
        riskLevel: body.riskLevel,
        upgraded: body.upgraded,
        repeat: body.repeat,
        category: body.category,
        text: body.text,
        responseText: null,
        capaIds: [capa.id],
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('inspection_observation', id),
        after: {
          inspectionId,
          number: body.number,
          riskLevel: body.riskLevel,
          category: body.category,
          capaId: capa.id,
        },
      });
      await publish(this.p, tctx, inspectionObservationRecorded, {
        inspectionId: inspectionId as UUID,
        riskLevel: body.riskLevel,
        category: body.category,
      });
      return observationView(row);
    });
  }
}
