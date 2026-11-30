/**
 * Versions des modèles REP (lot M6-27) : `GET|POST /rep-versions`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { RepWatchService } from './rep-watch.service.js';

/** Versions REP consignées. */
@Controller('api/v1/m6')
export class RepWatchController {
  constructor(@Inject(M6_TOKENS.repWatch) private readonly watch: RepWatchService) {}

  @Get('rep-versions')
  @RequirePermission('m6.profile.read')
  list(@Req() req: unknown) {
    return this.watch.list(toServiceContext(req));
  }

  @Post('rep-versions')
  @HttpCode(201)
  @RequirePermission('m6.profile.manage')
  record(@Body() body: unknown, @Req() req: unknown) {
    return this.watch.recordManual(toServiceContext(req), body);
  }
}
