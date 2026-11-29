/**
 * Paramètres, flags et maîtrise des changements (M0 §7.2 ; lot M0-50 ; REQ-M0-005) :
 * `GET /settings`, `GET /feature-flags`, `GET|POST /config-changes`,
 * `POST /config-changes/{id}/approve|reject`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { BiovigilError, m0Api, pageRequestQuerySchema } from '@biovigil/contracts';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import type { PrismaSettingsService } from './settings.service.js';
import { SETTINGS_SERVICE } from './tokens.js';

const changesQuerySchema = pageRequestQuerySchema.extend({
  status: z
    .string()
    .transform((s) => s.split(',').filter(Boolean))
    .pipe(z.array(z.enum(['proposed', 'approved', 'applied', 'rejected'])))
    .optional(),
});

/** Configuration. */
@Controller('api/v1/m0')
export class ConfigController {
  constructor(@Inject(SETTINGS_SERVICE) private readonly settings: PrismaSettingsService) {}

  @Get('settings')
  @RequirePermission('core.settings.propose')
  async getSettings() {
    return m0Api.settingsResponseSchema.parse(await this.settings.all());
  }

  /** Flags : valeur effective, valeur prudente et origine (approuvée ou prudente). */
  @Get('feature-flags')
  @RequireAccess('session')
  async flags() {
    const flags = await this.settings.listFlags();
    return flags.map((f) =>
      m0Api.featureFlagViewSchema.parse({
        key: f.key,
        enabled: f.enabled,
        prudentDefault: f.prudentDefault,
        ownerModule: f.ownerModule,
        descriptionKey: f.descriptionKey,
        version: f.version,
      }),
    );
  }

  /**
   * Écart avec le catalogue (`core.settings.propose`) : les **approbateurs** doivent voir les
   * demandes en attente (REQ-M0-005). Accès : l'une des permissions de proposition ou
   * d'approbation (paramètres ou flags).
   */
  @Get('config-changes')
  @RequireAccess('session')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const ctx = toServiceContext(req);
    const allowed = [
      'core.settings.propose',
      'core.settings.approve',
      'core.flags.propose',
      'core.flags.approve',
    ].some((p) => ctx.actor.permissions.has(p));
    if (!allowed) throw new BiovigilError('FORBIDDEN', 'errors.forbidden');
    const q = changesQuerySchema.parse(query);
    const page = await this.settings.listChanges(q.status ? { status: q.status } : {}, {
      ...(q.cursor ? { cursor: q.cursor } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
    return { ...page, items: page.items.map((c) => m0Api.configChangeViewSchema.parse(c)) };
  }

  @Post('config-changes')
  @HttpCode(201)
  @RequirePermission('core.settings.propose')
  async propose(@Body() body: unknown, @Req() req: unknown) {
    const view = await this.settings.propose(toServiceContext(req), body);
    return m0Api.configChangeViewSchema.parse(view);
  }

  @Post('config-changes/:id/approve')
  @HttpCode(200)
  @RequirePermission('core.settings.approve')
  async approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    const view = await this.settings.approveChange(toServiceContext(req), id, reason);
    return m0Api.configChangeViewSchema.parse(view);
  }

  @Post('config-changes/:id/reject')
  @HttpCode(200)
  @RequirePermission('core.settings.approve')
  async reject(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    const view = await this.settings.rejectChange(toServiceContext(req), id, reason);
    return m0Api.configChangeViewSchema.parse(view);
  }
}
