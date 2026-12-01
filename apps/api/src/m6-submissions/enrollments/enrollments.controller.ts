/**
 * Démarches externes et mode des canaux (lot M6-04) : `GET /enrollments`,
 * `PUT /enrollments/{kind}`, `GET /channels`, `PUT /channels/{id}` (demande RA du mode direct,
 * refusée tant que la barrière §11.1 tient).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Put, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m6EnrollmentParamsSchema,
  m6IdParamsSchema,
  m6UpdateChannelBodySchema,
} from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { M6Store } from '../store/store.js';
import type { EnrollmentService } from './enrollment.service.js';
import { ChannelConfigService } from '../channels/channel-config.service.js';

/** Démarches externes et canaux. */
@Controller('api/v1/m6')
export class EnrollmentsController {
  constructor(
    @Inject(M6_TOKENS.enrollments) private readonly enrollments: EnrollmentService,
    @Inject(M6_TOKENS.store) private readonly store: M6Store,
    @Inject(M6_TOKENS.channelConfig) private readonly channelConfig: ChannelConfigService,
  ) {}

  @Get('enrollments')
  @RequirePermission('m6.profile.read')
  list(@Req() req: unknown) {
    return this.enrollments.list(toServiceContext(req));
  }

  @Put('enrollments/:kind')
  @RequirePermission('m6.enrollment.manage')
  update(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { kind } = m6EnrollmentParamsSchema.parse(params);
    return this.enrollments.update(toServiceContext(req), kind, body);
  }

  @Get('channels')
  @RequirePermission('m6.channel.read')
  async channels() {
    const rows = await this.store.listChannels();
    return Promise.all(
      rows.map(async (c) => ({
        id: c.id,
        channel: c.channel,
        authority: c.authority,
        environment: c.environment,
        mode: c.mode,
        enabled: c.enabled,
        healthStatus: c.healthStatus,
        directModeGate: await this.enrollments.evaluateGate(c.channel, c.authority, c.environment),
      })),
    );
  }

  @Put('channels/:id')
  @RequirePermission('m6.channel.configure')
  async updateChannel(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const input = m6UpdateChannelBodySchema.parse(body);
    const ctx = toServiceContext(req);
    if (input.mode === 'direct') {
      const row = await this.enrollments.requestDirectMode(ctx, id as UUID, input.reason);
      return { id: row.id, mode: row.mode, raApproved: Boolean(row.approvedById) };
    }
    // Paramètres hors mode : destinataires, portail, activation (M6-17 à M6-19).
    if (ChannelConfigService.isSettingsUpdate(body)) {
      const row = await this.channelConfig.update(ctx, id as UUID, body);
      return { id: row.id, mode: row.mode, raApproved: Boolean(row.approvedById) };
    }
    const row = await this.store.getChannel(id as UUID);
    return row ? { id: row.id, mode: row.mode, raApproved: Boolean(row.approvedById) } : null;
  }
}
