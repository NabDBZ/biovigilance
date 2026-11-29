/**
 * Dossiers et demandes de numéro de dossier (lot M6-03 ; §3.1 étape 3, REQ-M6-016). Un numéro
 * de dossier se demande **au plus 8 semaines** avant le dépôt (nouveau dossier, conversion de
 * non-eCTD à eCTD ou numéro inconnu) : la demande crée la tâche « Demander un numéro de dossier »
 * et l'échéance `M6_DOSSIER_ID_WINDOW` (J-10 avant le dépôt prévu), respectée à l'attribution.
 * Le numéro suit `^(e\d{6}|[pdmvcq]\d{6}|f\d{7})$` (préfixe `e` à confirmer, QO-28).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  M6_DOSSIER_ID_WINDOW,
  m6AssignDossierIdBodySchema,
  m6CreateDossierBodySchema,
  m6CreateDossierIdRequestBodySchema,
  m6ListDossierIdRequestsQuerySchema,
  m6ListDossiersQuerySchema,
  submissionDossierCreated,
  submissionDossierIdRequested,
  type M6DossierIdRequestView,
  type M6DossierView,
} from '@biovigil/contracts/m6';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { DossierIdRequestRow, DossierRow } from '../store/model.js';
import { isInFlight, type M6Store } from '../store/store.js';

/** Fenêtre de demande d'un numéro de dossier : 8 semaines (REQ-M6-016). */
export const M6_DOSSIER_ID_WINDOW_DAYS = 56;

/** Date civile HE (`AAAA-MM-JJ`) d'un instant. */
export function torontoDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Jours civils entre deux dates `AAAA-MM-JJ`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Vue d'une demande. */
export function dossierIdRequestView(r: DossierIdRequestRow): M6DossierIdRequestView {
  return {
    id: r.id,
    ...(r.productId ? { productId: r.productId } : {}),
    plannedFilingDate: r.plannedFilingDate,
    ...(r.requestDocVersionId ? { requestDocVersionId: r.requestDocVersionId } : {}),
    ...(r.sentSubmissionId ? { sentSubmissionId: r.sentSubmissionId } : {}),
    ...(r.assignedDossierId ? { assignedDossierId: r.assignedDossierId } : {}),
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  };
}

const page = <T>(items: T[], limit = 50) => ({ items: items.slice(0, limit) });

/** Dossiers. */
export class DossierService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /** Vue d'un dossier, avec la transaction en vol (REQ-M6-010). */
  async view(d: DossierRow): Promise<M6DossierView> {
    const inFlight = (await this.store.listTransmissions({ dossierId: d.id })).find((t) =>
      isInFlight(t.status),
    );
    return {
      id: d.id,
      dossierCode: d.dossierCode,
      format: d.format,
      kind: d.kind,
      ...(d.productId ? { productId: d.productId } : {}),
      ...(d.lastSequence !== undefined ? { lastSequence: d.lastSequence } : {}),
      ...(d.nextSequence !== undefined ? { nextSequence: d.nextSequence } : {}),
      ...(d.convertedFromId ? { convertedFromId: d.convertedFromId } : {}),
      status: d.status,
      createdAt: d.createdAt.toISOString(),
      ...(inFlight ? { inFlightTransmissionId: inFlight.id } : {}),
    };
  }

  /** `GET /dossiers`. */
  async list(ctx: RequestContext, rawQuery: unknown) {
    const q = parseM6Input(m6ListDossiersQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.profile.read');
    const rows = (await this.store.listDossiers()).filter(
      (d) =>
        (!q.productId || d.productId === q.productId) &&
        (!q.status || q.status.includes(d.status)) &&
        (!q.format || d.format === q.format) &&
        (!q.dossierCode || d.dossierCode === q.dossierCode),
    );
    return page(await Promise.all(rows.map((d) => this.view(d))), q.limit);
  }

  /** `GET /dossiers/{id}`. */
  async get(ctx: RequestContext, id: UUID): Promise<M6DossierView> {
    await this.p.authz.assert(ctx, 'm6.profile.read');
    const d = await this.store.getDossier(id);
    if (!d) m6Fail('DOSSIER_NOT_FOUND', { dossierId: id });
    return this.view(d);
  }

  /** `POST /dossiers` : numéro attribué par Santé Canada (conversion non-eCTD → eCTD possible). */
  async create(ctx: RequestContext, raw: unknown): Promise<M6DossierView> {
    const body = parseM6Input(m6CreateDossierBodySchema, raw);
    if (body.convertedFromId) {
      const from = await this.store.getDossier(body.convertedFromId as UUID);
      if (!from) m6Fail('DOSSIER_NOT_FOUND', { dossierId: body.convertedFromId });
      // REQ-M6-019 : une fois en eCTD, le dossier reste en eCTD.
      if (from.format !== 'non_ectd' || body.format !== 'ectd') {
        m6Fail('PACKAGE_INVALID_STATE', { reason: 'conversion_non_ectd_to_ectd_only' });
      }
    }
    const row: DossierRow = {
      id: newId(this.p.clock),
      dossierCode: body.dossierCode,
      format: body.format,
      kind: body.kind,
      ...(body.productId ? { productId: body.productId as UUID } : {}),
      ...(body.convertedFromId ? { convertedFromId: body.convertedFromId as UUID } : {}),
      status: 'active',
      createdAt: this.p.clock.now(),
    };
    await write(this.p, ctx, 'm6.dossier.manage', undefined, async (tctx) => {
      await this.store.insertDossier(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('dossier', row.id),
        after: {
          dossierCode: row.dossierCode,
          format: row.format,
          kind: row.kind,
          convertedFromId: row.convertedFromId ?? null,
        },
        reason: body.reason,
      });
      await publish(this.p, tctx, submissionDossierCreated, {
        dossierId: row.id,
        format: row.format,
        ...(row.productId ? { productId: row.productId } : {}),
      });
    });
    return this.view(row);
  }

  /**
   * `POST /dossier-id-requests` (REQ-M6-016) : refusée plus de 8 semaines avant le dépôt ;
   * tâche « Demander un numéro de dossier » + échéance `M6_DOSSIER_ID_WINDOW`.
   */
  async requestDossierId(ctx: RequestContext, raw: unknown) {
    const body = parseM6Input(m6CreateDossierIdRequestBodySchema, raw);
    const today = torontoDate(this.p.clock.now());
    const lead = daysBetween(today, body.plannedFilingDate);
    if (lead > M6_DOSSIER_ID_WINDOW_DAYS) {
      m6Fail('DOSSIER_ID_REQUEST_TOO_EARLY', {
        plannedFilingDate: body.plannedFilingDate,
        opensOn: new Date(
          Date.parse(`${body.plannedFilingDate}T00:00:00Z`) -
            M6_DOSSIER_ID_WINDOW_DAYS * 86_400_000,
        )
          .toISOString()
          .slice(0, 10),
      });
    }
    const scheduler = this.p.deadlines?.schedule;
    if (!scheduler) throw new Error('m6.deadlines.scheduler_missing');
    const row: DossierIdRequestRow = {
      id: newId(this.p.clock),
      ...(body.productId ? { productId: body.productId as UUID } : {}),
      plannedFilingDate: body.plannedFilingDate,
      status: 'draft',
      createdAt: this.p.clock.now(),
    };
    return write(this.p, ctx, 'm6.dossier.manage', undefined, async (tctx) => {
      await this.store.saveDossierIdRequest(tctx, row);
      const entity = m6Ref('dossier_id_request', row.id);
      const deadline = await scheduler.call(this.p.deadlines, tctx, {
        rule: M6_DOSSIER_ID_WINDOW.code,
        entity,
        day0: body.plannedFilingDate,
        owner: { role: 'regulatory_affairs' },
      });
      const task = await this.p.tasks.create(tctx, {
        type: 'm6.dossier_id.request',
        entity,
        assigneeRole: 'regulatory_affairs',
        deadlineId: deadline.id,
        dueAt: deadline.dueAt,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity,
        after: {
          plannedFilingDate: row.plannedFilingDate,
          status: row.status,
          deadlineId: deadline.id,
        },
      });
      await publish(this.p, tctx, submissionDossierIdRequested, {
        dossierIdRequestId: row.id,
        ...(row.productId ? { productId: row.productId } : {}),
        plannedFilingDate: row.plannedFilingDate,
        taskId: task.id,
      });
      return { request: dossierIdRequestView(row), taskId: task.id, deadlineId: deadline.id };
    });
  }

  /** `GET /dossier-id-requests`. */
  async listRequests(ctx: RequestContext, rawQuery: unknown) {
    const q = parseM6Input(m6ListDossierIdRequestsQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.profile.read');
    const rows = (await this.store.listDossierIdRequests()).filter(
      (r) => !q.status || q.status.includes(r.status),
    );
    return page(rows.map(dossierIdRequestView), q.limit);
  }

  /** `POST /dossier-id-requests/{id}/assign` : numéro reçu, échéance `M6_DOSSIER_ID_WINDOW` respectée. */
  async assign(ctx: RequestContext, id: UUID, raw: unknown): Promise<M6DossierIdRequestView> {
    const body = parseM6Input(m6AssignDossierIdBodySchema, raw);
    const req = await this.store.getDossierIdRequest(id);
    if (!req) m6Fail('DOSSIER_ID_REQUEST_NOT_FOUND', { dossierIdRequestId: id });
    if (req.status === 'assigned' || req.status === 'cancelled') {
      m6Fail('PACKAGE_INVALID_STATE', { dossierIdRequestId: id, status: req.status });
    }
    const dossier = await this.store.getDossier(body.dossierId as UUID);
    if (!dossier) m6Fail('DOSSIER_NOT_FOUND', { dossierId: body.dossierId });
    const next: DossierIdRequestRow = { ...req, status: 'assigned', assignedDossierId: dossier.id };
    await write(this.p, ctx, 'm6.dossier.manage', undefined, async (tctx) => {
      await this.store.saveDossierIdRequest(tctx, next);
      const entity = m6Ref('dossier_id_request', req.id);
      for (const d of (await this.p.deadlines?.listForEntity?.(entity)) ?? []) {
        if (
          d.rule === M6_DOSSIER_ID_WINDOW.code &&
          d.status !== 'met' &&
          this.p.deadlines?.markMet
        ) {
          await this.p.deadlines.markMet(tctx, d.id, {
            kind: 'entity_state',
            ref: `m6_dossier_id_request:${req.id}:assigned`,
          });
        }
      }
      await audit(this.p, tctx, {
        action: 'update',
        entity,
        before: { status: req.status },
        after: {
          status: 'assigned',
          assignedDossierId: dossier.id,
          dossierCode: dossier.dossierCode,
        },
        reason: body.reason,
      });
    });
    return dossierIdRequestView(next);
  }
}
