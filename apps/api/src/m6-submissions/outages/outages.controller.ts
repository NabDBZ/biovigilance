/**
 * Pannes de canal et repli (lot M6-20) : `GET|POST /outages`, `PATCH /outages/{id}/close`,
 * `POST /transmissions/{id}/fallback`.
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m6IdParamsSchema, m6ListOutagesQuerySchema } from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM6Input } from '../common/platform.js';
import { M6_TOKENS } from '../common/tokens.js';
import { transmissionView } from '../submissions/views.js';
import type { OutageService } from './outage.service.js';

/** Pannes et repli. */
@Controller('api/v1/m6')
export class OutagesController {
  constructor(@Inject(M6_TOKENS.outages) private readonly outages: OutageService) {}

  @Get('outages')
  @RequirePermission('m6.transmission.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM6Input(m6ListOutagesQuerySchema, query);
    const items = await this.outages.list(toServiceContext(req), {
      ...(q.open ? { open: q.open === 'true' } : {}),
      ...(q.channel ? { channels: q.channel } : {}),
    });
    return { items, total: items.length };
  }

  @Post('outages')
  @HttpCode(201)
  @RequirePermission('m6.outage.manage')
  declare(@Body() body: unknown, @Req() req: unknown) {
    return this.outages.declare(toServiceContext(req), body);
  }

  @Patch('outages/:id/close')
  @RequirePermission('m6.outage.manage')
  close(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseM6Input(m6IdParamsSchema, params);
    return this.outages.close(toServiceContext(req), id as UUID, body);
  }

  @Post('transmissions/:id/fallback')
  @HttpCode(201)
  @RequirePermission('m6.transmission.fallback')
  async fallback(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseM6Input(m6IdParamsSchema, params);
    return transmissionView(
      await this.outages.startFallback(toServiceContext(req), id as UUID, body),
    );
  }
}
