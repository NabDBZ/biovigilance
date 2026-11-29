/**
 * Jours fériés (`holiday_calendar_days` ; INT-09, QO-68) : lecture des lignes **approuvées**
 * pour le calcul, liste pour l'affichage, et modification **par demande de changement**
 * (`ConfigChangeRequest`, `target_kind = 'holiday'`, REQ-M0-005) : la proposition crée la
 * demande ; l'application n'est possible qu'après approbation par une autre personne
 * (l'approbation elle-même relève de M0-50).
 *
 * Aucun jour férié n'est codé : le moteur ne connaît que les lignes reçues (QO-68).
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  holidayCalendarSchema,
  isoDateSchema,
  type AuditService,
  type Clock,
  type HolidayCalendar,
  type IsoDate,
  type JsonValue,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import {
  createHolidayProvider,
  type InMemoryHolidayProvider,
} from '../compute/holiday-provider.js';
import { txOf, type Db } from '../service/db.js';

/** Jour férié (forme de `holidayViewSchema`). */
export interface HolidayView {
  id: UUID;
  calendar: HolidayCalendar;
  date: IsoDate;
  nameFr: string;
  nameEn: string;
  sourceUrl: string;
  approvedBy?: UUID;
}

/** Proposition d'un jour férié (forme de `holidayBodySchema`). */
export interface HolidayProposal {
  calendar: HolidayCalendar;
  date: IsoDate;
  nameFr: string;
  nameEn: string;
  sourceUrl: string;
}

/** Date `@db.Date` → `YYYY-MM-DD`. */
export function isoDateOf(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` → date `@db.Date` (minuit UTC). */
export function dbDateOf(date: IsoDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

type HolidayRow = Prisma.HolidayCalendarDayGetPayload<object>;

function toView(r: HolidayRow): HolidayView {
  return {
    id: r.id as UUID,
    calendar: r.calendar as HolidayCalendar,
    date: isoDateOf(r.date),
    nameFr: r.nameFr,
    nameEn: r.nameEn,
    sourceUrl: r.sourceUrl,
    ...(r.approvedBy ? { approvedBy: r.approvedBy as UUID } : {}),
  };
}

/** Clé cible d'une demande de changement de jour férié. */
export function holidayTargetKey(calendar: HolidayCalendar, date: IsoDate): string {
  return `holiday.${calendar}.${date}`;
}

/** Dépôt des jours fériés. */
export class PrismaHolidayRepository {
  constructor(
    private readonly deps: { prisma: PrismaClient; audit: AuditService; clock?: Clock },
  ) {}

  /** Fournisseur de calcul : lignes approuvées des calendriers demandés seulement. */
  async provider(
    calendars: readonly HolidayCalendar[],
    db: Db = this.deps.prisma,
  ): Promise<InMemoryHolidayProvider> {
    const rows =
      calendars.length === 0
        ? []
        : await db.holidayCalendarDay.findMany({
            where: { calendar: { in: [...calendars] }, approvedBy: { not: null } },
          });
    return createHolidayProvider(
      rows.map((r) => ({
        calendar: r.calendar as HolidayCalendar,
        date: isoDateOf(r.date),
        approvedBy: r.approvedBy,
      })),
    );
  }

  /** Liste (affichage), filtrée par calendrier et par année. */
  async list(filter: { calendar?: HolidayCalendar; year?: number } = {}): Promise<HolidayView[]> {
    const where: Prisma.HolidayCalendarDayWhereInput = {};
    if (filter.calendar) where.calendar = filter.calendar;
    if (filter.year) {
      where.date = {
        gte: dbDateOf(`${filter.year}-01-01`),
        lt: dbDateOf(`${filter.year + 1}-01-01`),
      };
    }
    const rows = await this.deps.prisma.holidayCalendarDay.findMany({
      where,
      orderBy: [{ date: 'asc' }, { calendar: 'asc' }],
    });
    return rows.map(toView);
  }

  /** Propose un jour férié : crée une `ConfigChangeRequest` (auditée). */
  async propose(
    ctx: RequestContext & { tx: TxClient },
    input: HolidayProposal,
    reason: string,
  ): Promise<{ changeRequestId: UUID }> {
    const calendar = holidayCalendarSchema.parse(input.calendar) as HolidayCalendar;
    const date = isoDateSchema.parse(input.date);
    if (!reason.trim())
      throw new BiovigilError('REASON_REQUIRED', 'errors.deadlines.holiday_reason');
    const db = txOf(ctx);
    const key = holidayTargetKey(calendar, date);
    const existing = await db.holidayCalendarDay.findUnique({
      where: { calendar_date: { calendar, date: dbDateOf(date) } },
    });
    const row = await db.configChangeRequest.create({
      data: {
        targetKind: 'holiday',
        targetKey: key,
        proposed: { ...input, calendar, date },
        current: existing ? (toView(existing) as unknown as Prisma.InputJsonValue) : undefined,
        reason: reason.trim(),
        proposedBy: ctx.actor.id,
      },
      select: { id: true },
    });
    await this.deps.audit.record(ctx, {
      action: 'create',
      entity: { module: 'm0', type: 'config_change_request', id: row.id as UUID },
      after: { targetKind: 'holiday', targetKey: key },
      reason: reason.trim(),
    });
    return { changeRequestId: row.id as UUID };
  }

  /**
   * Applique une demande **approuvée** par une autre personne que le demandeur : crée ou met à
   * jour la ligne, avec l'approbateur (auditée).
   */
  async apply(ctx: RequestContext & { tx: TxClient }, changeRequestId: UUID): Promise<HolidayView> {
    const db = txOf(ctx);
    const req = await db.configChangeRequest.findUnique({ where: { id: changeRequestId } });
    if (!req || req.targetKind !== 'holiday') {
      throw new BiovigilError('NOT_FOUND', 'errors.deadlines.holiday_change_not_found', {
        changeRequestId,
      });
    }
    if (req.status !== 'approved' || !req.approvedBy) {
      throw new BiovigilError('INVALID_STATE', 'errors.deadlines.holiday_change_not_approved', {
        changeRequestId,
        status: req.status,
      });
    }
    if (req.approvedBy === req.proposedBy) {
      throw new BiovigilError('FORBIDDEN', 'errors.deadlines.holiday_change_same_person', {
        changeRequestId,
      });
    }
    const p = req.proposed as unknown as HolidayProposal;
    const calendar = holidayCalendarSchema.parse(p.calendar) as HolidayCalendar;
    const date = dbDateOf(isoDateSchema.parse(p.date));
    const before = await db.holidayCalendarDay.findUnique({
      where: { calendar_date: { calendar, date } },
    });
    const data = {
      nameFr: p.nameFr,
      nameEn: p.nameEn,
      sourceUrl: p.sourceUrl,
      approvedBy: req.approvedBy,
    };
    const row = await db.holidayCalendarDay.upsert({
      where: { calendar_date: { calendar, date } },
      create: { calendar, date, ...data },
      update: data,
    });
    await db.configChangeRequest.update({
      where: { id: changeRequestId },
      data: { status: 'applied', appliedAt: this.deps.clock?.now() ?? new Date() },
    });
    const view = toView(row);
    await this.deps.audit.record(ctx, {
      action: before ? 'update' : 'create',
      entity: { module: 'm0', type: 'holiday_calendar_day', id: view.id },
      before: before ? (toView(before) as unknown as JsonValue) : null,
      after: view as unknown as JsonValue,
      reason: req.reason,
      approvedBy: req.approvedBy as UUID,
    });
    return view;
  }
}
