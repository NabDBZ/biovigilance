/**
 * Contrôleurs REST des échéances (M0 §7.2 ; `GET /deadlines`, `GET /deadlines/{id}`,
 * `POST /deadlines/{id}/waive`, `GET /deadline-rules`, `POST /deadline-rules/preview`,
 * `GET/POST /holidays`), livrés en **module Nest autonome** tant que `apps/api` (M0-09) n'est
 * pas sur `main` : l'API l'importe par `DeadlinesHttpModule.forRoot(...)` et fournit la
 * résolution du `RequestContext` (intergiciel de M0-09). Les entrées sont validées par les
 * schémas Zod de `@biovigil/contracts` (`m0Api`) ; les erreurs sont des `BiovigilError` (le
 * filtre d'erreurs de l'API les traduit, sans PII).
 *
 * Sous-chemin `@biovigil/deadlines/nest` (dépendance pair `@nestjs/common`).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  type DynamicModule,
} from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import {
  BiovigilError,
  m0Api,
  type DeadlineComputationResult,
  type DeadlineRuleDef,
  type DeadlineView,
  type HolidayCalendar,
  type Page,
  type RequestContext,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import type { z } from 'zod';
import type { HolidayView } from '../../holidays/repository.js';
import type { PrismaDeadlineService } from '../service.js';

/** Jeton des options du module. */
export const DEADLINES_HTTP_OPTIONS = 'biovigil:deadlines:http-options';

/** Options de {@link DeadlinesHttpModule}. */
export interface DeadlinesHttpOptions {
  prisma: PrismaClient;
  service: PrismaDeadlineService;
  /** Contexte de la requête (fourni par l'intergiciel `RequestContext` de `apps/api`). */
  context: (req: unknown) => RequestContext;
  /**
   * Monte `GET/POST /holidays` (défaut : oui). `apps/api` les sert déjà par le module des
   * référentiels (M0-42, approbation par une seconde personne) : `false` évite le doublon.
   */
  holidays?: boolean;
}

function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value ?? {});
  if (!r.success) {
    throw new BiovigilError('VALIDATION', 'errors.validation.invalid_request', {
      issues: r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
    });
  }
  return r.data;
}

function assertPermission(ctx: RequestContext, permission: string): void {
  if (!ctx.actor.permissions.has(permission)) {
    throw new BiovigilError('FORBIDDEN', 'errors.authz.forbidden', { permission });
  }
}

/** `/api/v1/m0/deadlines`, `/deadline-rules`, `/holidays`. */
@Controller('api/v1/m0')
export class DeadlinesController {
  constructor(@Inject(DEADLINES_HTTP_OPTIONS) private readonly opts: DeadlinesHttpOptions) {}

  private ctx(req: unknown): RequestContext {
    return this.opts.context(req);
  }

  private inTx<T>(ctx: RequestContext, fn: (c: RequestContext & { tx: TxClient }) => Promise<T>) {
    return this.opts.prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }));
  }

  @Get('deadlines')
  async list(@Req() req: unknown, @Query() query: unknown): Promise<Page<DeadlineView>> {
    const q = parse(m0Api.deadlinesQuerySchema, query);
    return this.opts.service.query(
      this.ctx(req),
      {
        ...(q.status ? { status: q.status } : {}),
        ...(q.dueBefore ? { dueBefore: q.dueBefore } : {}),
        ...(q.module ? { module: q.module } : {}),
        ...(q.ownerUserId ? { ownerUserId: q.ownerUserId } : {}),
        ...(q.rule ? { rule: q.rule } : {}),
        ...(q.entityType ? { entityType: q.entityType } : {}),
        ...(q.entityId ? { entityId: q.entityId as UUID } : {}),
      },
      { ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.limit ? { limit: q.limit } : {}) },
    );
  }

  @Get('deadlines/:id')
  async get(@Req() req: unknown, @Param('id') id: string): Promise<DeadlineView> {
    return this.opts.service.get(this.ctx(req), id as UUID);
  }

  @Post('deadlines/:id/waive')
  @HttpCode(200)
  async waive(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DeadlineView> {
    const ctx = this.ctx(req);
    assertPermission(ctx, 'core.deadline.waive');
    const b = parse(m0Api.waiveBodySchema, body);
    return this.inTx(ctx, (c) =>
      this.opts.service.waive(c, id as UUID, b.justification, b.signatureId),
    );
  }

  @Get('deadline-rules')
  rules(@Req() req: unknown): DeadlineRuleDef[] {
    assertPermission(this.ctx(req), 'core.deadline.read');
    return this.opts.service.rules.list();
  }

  @Post('deadline-rules/preview')
  @HttpCode(200)
  async preview(@Req() req: unknown, @Body() body: unknown): Promise<DeadlineComputationResult> {
    assertPermission(this.ctx(req), 'core.deadline.read');
    const b = parse(m0Api.deadlinePreviewBodySchema, body);
    const d = await this.opts.service.preview(b.rule, {
      day0: b.day0,
      ...(b.day0At ? { day0At: b.day0At } : {}),
      ...(b.dueAt ? { dueAt: b.dueAt } : {}),
    });
    return { dueAt: d.dueAt, reminders: d.reminders.map((r) => ({ label: r.label, at: r.at })) };
  }
}

/** `/api/v1/m0/holidays` (facultatif : `DeadlinesHttpOptions.holidays`). */
@Controller('api/v1/m0')
export class DeadlineHolidaysController {
  constructor(@Inject(DEADLINES_HTTP_OPTIONS) private readonly opts: DeadlinesHttpOptions) {}

  private ctx(req: unknown): RequestContext {
    return this.opts.context(req);
  }

  private inTx<T>(ctx: RequestContext, fn: (c: RequestContext & { tx: TxClient }) => Promise<T>) {
    return this.opts.prisma.$transaction((tx) => fn({ ...ctx, tx: tx as unknown as TxClient }));
  }

  @Get('holidays')
  async holidays(@Req() req: unknown, @Query() query: unknown): Promise<HolidayView[]> {
    assertPermission(this.ctx(req), 'core.holiday.manage');
    const q = parse(m0Api.holidaysQuerySchema, query);
    return this.opts.service.holidays.list({
      ...(q.calendar ? { calendar: q.calendar as HolidayCalendar } : {}),
      ...(q.year ? { year: q.year } : {}),
    });
  }

  @Post('holidays')
  async proposeHoliday(
    @Req() req: unknown,
    @Body() body: unknown,
  ): Promise<{ changeRequestId: UUID }> {
    const ctx = this.ctx(req);
    assertPermission(ctx, 'core.holiday.manage');
    const b = parse(m0Api.holidayBodySchema, body);
    // Le motif de la demande de changement est la source officielle du jour férié.
    return this.inTx(ctx, (c) =>
      this.opts.service.holidays.propose(c, b, `source: ${b.sourceUrl}`),
    );
  }
}

/** Module Nest des échéances. */
@Module({})
export class DeadlinesHttpModule {
  static forRoot(options: DeadlinesHttpOptions): DynamicModule {
    return {
      module: DeadlinesHttpModule,
      controllers: [
        DeadlinesController,
        ...(options.holidays === false ? [] : [DeadlineHolidaysController]),
      ],
      providers: [{ provide: DEADLINES_HTTP_OPTIONS, useValue: options }],
    };
  }
}
