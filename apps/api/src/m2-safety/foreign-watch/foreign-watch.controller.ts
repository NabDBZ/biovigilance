/**
 * Endpoints de la veille étrangère (`/api/v1/m2/foreign-authorities`, `/foreign-watch-runs`,
 * `/foreign-watch/inbox`, lot M2-15).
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
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2AuthorityParamsSchema,
  m2ForeignAuthoritySchema,
  m2ForeignWatchRunSchema,
  m2IdParamsSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { ForeignWatchService } from './foreign-watch.service.js';

/** Veille des autorités étrangères. */
@Controller('api/v1/m2')
export class ForeignWatchController {
  constructor(@Inject(M2_TOKENS.foreignWatch) private readonly svc: ForeignWatchService) {}

  @Get('foreign-authorities')
  @RequirePermission('m2.foreign_authority.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.listAuthorities(toServiceContext(req), query);
  }

  @Get('foreign-authorities/:code')
  @RequirePermission('m2.foreign_authority.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { code } = parseInput(m2AuthorityParamsSchema, params);
    return m2ForeignAuthoritySchema.parse(await this.svc.getAuthority(toServiceContext(req), code));
  }

  @Put('foreign-authorities/:code')
  @RequirePermission('m2.foreign_authority.manage')
  async put(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { code } = parseInput(m2AuthorityParamsSchema, params);
    return m2ForeignAuthoritySchema.parse(
      await this.svc.putAuthority(toServiceContext(req), code, body),
    );
  }

  @Get('foreign-watch-runs')
  @RequirePermission('m2.foreign_authority.read')
  runs(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.listRuns(toServiceContext(req), query);
  }

  @Post('foreign-watch-runs')
  @RequirePermission('m2.foreign_watch.review')
  async manual(@Body() body: unknown, @Req() req: unknown) {
    return m2ForeignWatchRunSchema.parse(
      await this.svc.recordManualRun(toServiceContext(req), body),
    );
  }

  @Get('foreign-watch/inbox')
  @RequirePermission('m2.foreign_watch.review')
  inbox(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.inbox(toServiceContext(req), query);
  }

  @Post('foreign-watch/inbox/:id/dismiss')
  @HttpCode(204)
  @RequirePermission('m2.foreign_watch.review')
  async dismiss(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    await this.svc.dismissItem(toServiceContext(req), id as UUID, body);
  }
}
