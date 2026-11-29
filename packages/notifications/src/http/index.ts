/**
 * Contrôleurs REST des notifications (M0 §7.2 : `GET /notifications`, `POST /notifications/read`,
 * `GET/PUT /notification-preferences` ; accès « session »), livrés en **module Nest autonome**
 * tant que `apps/api` (M0-09) n'est pas sur `main`. L'API fournit la résolution du
 * `RequestContext` ; les entrées sont validées par les schémas de `@biovigil/contracts`.
 *
 * Sous-chemin `@biovigil/notifications/nest` (dépendance pair `@nestjs/common`).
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
  Post,
  Put,
  Query,
  Req,
  type DynamicModule,
} from '@nestjs/common';
import {
  BiovigilError,
  m0Api,
  pageRequestQuerySchema,
  type InboxItem,
  type Page,
  type RequestContext,
} from '@biovigil/contracts';
import type { NotificationPreferenceView, PrismaNotificationService } from '../service.js';

/** Jeton des options du module. */
export const NOTIFICATIONS_HTTP_OPTIONS = 'biovigil:notifications:http-options';

/** Options de {@link NotificationsHttpModule}. */
export interface NotificationsHttpOptions {
  service: PrismaNotificationService;
  context: (req: unknown) => RequestContext;
}

function session(ctx: RequestContext): RequestContext {
  if (ctx?.actor?.kind !== 'user') {
    throw new BiovigilError('FORBIDDEN', 'errors.authz.session_required');
  }
  return ctx;
}

function invalid(issues: { path: (string | number)[]; code: string }[]): BiovigilError {
  return new BiovigilError('VALIDATION', 'errors.validation.invalid_request', {
    issues: issues.map((i) => `${i.path.join('.')}:${i.code}`),
  });
}

/** `/api/v1/m0/notifications`, `/notification-preferences`. */
@Controller('api/v1/m0')
export class NotificationsController {
  constructor(
    @Inject(NOTIFICATIONS_HTTP_OPTIONS) private readonly opts: NotificationsHttpOptions,
  ) {}

  @Get('notifications')
  async inbox(@Req() req: unknown, @Query() query: unknown): Promise<Page<InboxItem>> {
    const ctx = session(this.opts.context(req));
    const q = pageRequestQuerySchema.safeParse(query ?? {});
    if (!q.success) throw invalid(q.error.issues);
    return this.opts.service.inbox(ctx, {
      ...(q.data.cursor ? { cursor: q.data.cursor } : {}),
      ...(q.data.limit ? { limit: q.data.limit } : {}),
    });
  }

  @Post('notifications/read')
  @HttpCode(204)
  async read(@Req() req: unknown, @Body() body: unknown): Promise<void> {
    const ctx = session(this.opts.context(req));
    const b = m0Api.notificationsReadBodySchema.safeParse(body ?? {});
    if (!b.success) throw invalid(b.error.issues);
    await this.opts.service.markRead(ctx, b.data.ids);
  }

  @Get('notification-preferences')
  async preferences(@Req() req: unknown): Promise<{ items: NotificationPreferenceView[] }> {
    return this.opts.service.preferences(session(this.opts.context(req)));
  }

  @Put('notification-preferences')
  async setPreferences(
    @Req() req: unknown,
    @Body() body: unknown,
  ): Promise<{ items: NotificationPreferenceView[] }> {
    const ctx = session(this.opts.context(req));
    const b = m0Api.notificationPreferencesSchema.safeParse(body ?? {});
    if (!b.success) throw invalid(b.error.issues);
    return this.opts.service.setPreferences(ctx, b.data);
  }
}

/** Module Nest des notifications. */
@Module({})
export class NotificationsHttpModule {
  static forRoot(options: NotificationsHttpOptions): DynamicModule {
    return {
      module: NotificationsHttpModule,
      controllers: [NotificationsController],
      providers: [{ provide: NOTIFICATIONS_HTTP_OPTIONS, useValue: options }],
    };
  }
}
