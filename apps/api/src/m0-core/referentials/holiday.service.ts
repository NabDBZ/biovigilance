/**
 * Calendriers des jours fériés (`holiday_calendar_days`, M0 §5.2, §7.2 ; lot M0-42) : **saisis**
 * par une demande de changement (`ConfigChangeRequest`, `target_kind = holiday`), puis
 * **approuvés** par une seconde personne qui détient le rôle d'approbation (`qa`, matrice §4.2 :
 * l'admin système propose, l'AQ approuve). Seul un jour approuvé existe dans le calendrier.
 *
 * Aucun calendrier n'est amorcé : les dates ne figurent pas dans la spec (saisie administrée, avec
 * la page officielle en référence, M0 §11). Les jours fériés servent à l'affichage ; le moteur ne
 * reporte une échéance que si le flag `deadlines.holiday_extension.<RULE_CODE>` est approuvé.
 *
 * @packageDocumentation
 */
import type { ConfigChangeRequest, HolidayCalendarDay, PrismaClient } from '@prisma/client';
import {
  coreConfigChanged,
  m0Api,
  reasonSchema,
  uuidSchema,
  type AuditService,
  type AuthzService,
  type EventBus,
  type JsonValue,
  type Page,
  type PageRequest,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { fail, inTransaction, isoDate, dbDate, m0Ref, nextCursor, pageWindow } from './support.js';

/** Rôles qui peuvent approuver un jour férié (matrice §4.2 : `qa`). */
export const HOLIDAY_APPROVER_ROLES: readonly string[] = ['qa'];

/** Type de cible des demandes de changement des jours fériés. */
export const HOLIDAY_TARGET_KIND = 'holiday';

type HolidayView = ReturnType<typeof m0Api.holidayViewSchema.parse>;
type ConfigChangeView = ReturnType<typeof m0Api.configChangeViewSchema.parse>;
type HolidayBody = ReturnType<typeof m0Api.holidayBodySchema.parse>;

/** Dépendances. */
export interface HolidayCalendarServiceDeps {
  db: PrismaClient;
  audit: Pick<AuditService, 'record'>;
  events: Pick<EventBus, 'publish'>;
  authz: Pick<AuthzService, 'assert'>;
  /** Rôles RBAC effectifs de l'acteur (base) ; défaut : `ctx.actor.roles`. */
  rolesOf?: (ctx: RequestContext) => Promise<readonly string[]>;
  now?: () => Date;
}

function holidayView(r: HolidayCalendarDay): HolidayView {
  return {
    id: r.id as UUID,
    calendar: r.calendar as HolidayView['calendar'],
    date: isoDate(r.date),
    nameFr: r.nameFr,
    nameEn: r.nameEn,
    sourceUrl: r.sourceUrl,
    ...(r.approvedBy ? { approvedBy: r.approvedBy as UUID } : {}),
  };
}

function changeView(r: ConfigChangeRequest): ConfigChangeView {
  return {
    id: r.id as UUID,
    target: { kind: r.targetKind as ConfigChangeView['target']['kind'], key: r.targetKey },
    proposed: r.proposed as JsonValue,
    ...(r.current !== null ? { current: r.current as JsonValue } : {}),
    reason: r.reason,
    status: r.status,
    proposedBy: r.proposedBy as UUID,
    ...(r.approvedBy ? { approvedBy: r.approvedBy as UUID } : {}),
    ...(r.appliedAt ? { appliedAt: r.appliedAt.toISOString() } : {}),
    createdAt: r.createdAt.toISOString(),
  };
}

/** Service des jours fériés. */
export class HolidayCalendarService {
  private readonly now: () => Date;

  constructor(private readonly deps: HolidayCalendarServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** Jours fériés approuvés (filtre par calendrier et par année). */
  async list(filter: { calendar?: string; year?: number } = {}): Promise<HolidayView[]> {
    const rows = await this.deps.db.holidayCalendarDay.findMany({
      where: {
        approvedBy: { not: null },
        ...(filter.calendar ? { calendar: filter.calendar } : {}),
        ...(filter.year
          ? { date: { gte: dbDate(`${filter.year}-01-01`), lte: dbDate(`${filter.year}-12-31`) } }
          : {}),
      },
      orderBy: [{ date: 'asc' }, { calendar: 'asc' }],
    });
    return rows.map(holidayView);
  }

  /** Demandes de jours fériés. */
  async listChanges(
    ctx: RequestContext,
    filter: { status?: ConfigChangeRequest['status'][] } = {},
    page: PageRequest = {},
  ): Promise<Page<ConfigChangeView>> {
    await this.deps.authz.assert(ctx, 'core.holiday.manage');
    const { skip, take } = pageWindow(page);
    const where = {
      targetKind: HOLIDAY_TARGET_KIND,
      ...(filter.status ? { status: { in: filter.status } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.deps.db.configChangeRequest.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.deps.db.configChangeRequest.count({ where }),
    ]);
    return { items: rows.map(changeView), total, ...nextCursor(skip, rows.length, total) };
  }

  /** Propose un jour férié (demande de changement, appliquée à l'approbation). */
  async propose(ctx: RequestContext, input: unknown): Promise<{ changeRequestId: UUID }> {
    const body: HolidayBody = m0Api.holidayBodySchema.parse(input);
    // Clé au format `configKeySchema` (ex. `holidays.QC.2027-06-24`).
    const key = `holidays.${body.calendar}.${body.date}`;
    return inTransaction(this.deps.db, ctx, async (tx, tctx) => {
      await this.deps.authz.assert(ctx, 'core.holiday.manage', {
        attributes: { action: 'propose', calendar: body.calendar },
      });
      const exists = await tx.holidayCalendarDay.count({
        where: { calendar: body.calendar, date: dbDate(body.date) },
      });
      if (exists) fail('CONFLICT', 'errors.holidays.already_exists', { calendar: body.calendar });
      const pending = await tx.configChangeRequest.count({
        where: { targetKind: HOLIDAY_TARGET_KIND, targetKey: key, status: 'proposed' },
      });
      if (pending)
        fail('CONFLICT', 'errors.holidays.already_proposed', { calendar: body.calendar });
      const row = await tx.configChangeRequest.create({
        data: {
          targetKind: HOLIDAY_TARGET_KIND,
          targetKey: key,
          proposed: body,
          reason: `Source : ${body.sourceUrl}`,
          proposedBy: ctx.actor.id,
        },
      });
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: m0Ref('config_change_request', row.id),
        after: { targetKind: HOLIDAY_TARGET_KIND, targetKey: key, proposed: body as JsonValue },
      });
      return { changeRequestId: row.id as UUID };
    });
  }

  private async requireProposed(
    tx: Pick<PrismaClient, 'configChangeRequest'>,
    id: string,
  ): Promise<ConfigChangeRequest> {
    if (!uuidSchema.safeParse(id).success) fail('VALIDATION', 'errors.holidays.bad_id');
    const row = await tx.configChangeRequest.findUnique({ where: { id } });
    if (!row || row.targetKind !== HOLIDAY_TARGET_KIND) {
      fail('NOT_FOUND', 'errors.holidays.change_not_found');
    }
    if (row.status !== 'proposed') {
      fail('INVALID_STATE', 'errors.holidays.not_proposed', { status: row.status });
    }
    return row;
  }

  /** Contrôles de la seconde personne (ni le demandeur, ni un rôle sans approbation). */
  private async assertApprover(ctx: RequestContext, row: ConfigChangeRequest): Promise<void> {
    await this.deps.authz.assert(ctx, 'core.holiday.manage', {
      entity: m0Ref('config_change_request', row.id),
      attributes: { action: 'approve', requestedBy: row.proposedBy },
    });
    if (row.proposedBy === ctx.actor.id)
      fail('FORBIDDEN', 'errors.holidays.requester_cannot_approve');
    const roles = this.deps.rolesOf ? await this.deps.rolesOf(ctx) : ctx.actor.roles;
    if (!roles.some((r) => HOLIDAY_APPROVER_ROLES.includes(r))) {
      fail('FORBIDDEN', 'errors.holidays.approver_role_required');
    }
  }

  /** Approuve et applique un jour férié proposé. */
  async approve(ctx: RequestContext, id: string, reason: string): Promise<HolidayView> {
    const why = reasonSchema.parse(reason);
    return inTransaction(this.deps.db, ctx, async (tx, tctx) => {
      const row = await this.requireProposed(tx, id);
      await this.assertApprover(ctx, row);
      const body = m0Api.holidayBodySchema.parse(row.proposed);
      const appliedAt = this.now();
      const updated = await tx.configChangeRequest.updateMany({
        where: { id, status: 'proposed' },
        data: { status: 'applied', approvedBy: ctx.actor.id, appliedAt },
      });
      if (updated.count !== 1) fail('CONFLICT', 'errors.holidays.concurrent_decision');
      const day = await tx.holidayCalendarDay.create({
        data: {
          calendar: body.calendar,
          date: dbDate(body.date),
          nameFr: body.nameFr,
          nameEn: body.nameEn,
          sourceUrl: body.sourceUrl,
          approvedBy: ctx.actor.id,
        },
      });
      const view = holidayView(day);
      await this.deps.audit.record(tctx, {
        action: 'config_change',
        entity: m0Ref('config_change_request', id),
        before: { status: 'proposed' },
        after: { status: 'applied', holidayId: day.id, appliedAt: appliedAt.toISOString() },
        reason: why,
        approvedBy: ctx.actor.id,
      });
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: m0Ref('holiday_calendar_day', day.id),
        after: view as JsonValue,
        approvedBy: ctx.actor.id,
      });
      await this.deps.events.publish(tctx, coreConfigChanged, {
        changeRequestId: id as UUID,
        targetKind: HOLIDAY_TARGET_KIND,
        targetKey: row.targetKey,
      });
      return view;
    });
  }

  /** Rejette un jour férié proposé. */
  async reject(ctx: RequestContext, id: string, reason: string): Promise<ConfigChangeView> {
    const why = reasonSchema.parse(reason);
    return inTransaction(this.deps.db, ctx, async (tx, tctx) => {
      const row = await this.requireProposed(tx, id);
      await this.assertApprover(ctx, row);
      const updated = await tx.configChangeRequest.updateMany({
        where: { id, status: 'proposed' },
        data: { status: 'rejected', approvedBy: ctx.actor.id },
      });
      if (updated.count !== 1) fail('CONFLICT', 'errors.holidays.concurrent_decision');
      await this.deps.audit.record(tctx, {
        action: 'config_change',
        entity: m0Ref('config_change_request', id),
        before: { status: 'proposed' },
        after: { status: 'rejected' },
        reason: why,
      });
      return changeView(await tx.configChangeRequest.findUniqueOrThrow({ where: { id } }));
    });
  }
}
