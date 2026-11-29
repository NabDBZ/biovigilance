/**
 * Endpoints des sources et des revues locales (lot M3-12) : `GET /sources`, `GET /sources/:id`,
 * `PUT /sources/:id`, `POST /local-sources/:id/reviews` ; route locale `GET /local-sources`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Put, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { pageSchema } from '@biovigil/contracts';
import {
  m3IdParamsSchema,
  m3LocalSourceReviewSchema,
  m3SourceSchema,
} from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { LocalSourceService } from './local-source.service.js';

const id = (params: unknown) => parseM3Input(m3IdParamsSchema, params).id as UUID;

/** Sources et revues locales. */
@Controller('api/v1/m3')
export class LocalSourcesController {
  constructor(@Inject(M3_TOKENS.localSources) private readonly local: LocalSourceService) {}

  @Get('sources')
  @RequirePermission('m3.source.read')
  async sources(@Req() req: unknown) {
    const items = await this.local.sources(toServiceContext(req));
    return pageSchema(m3SourceSchema).parse({ items, total: items.length });
  }

  @Get('sources/:id')
  @RequirePermission('m3.source.read')
  async source(@Param() params: unknown, @Req() req: unknown) {
    return m3SourceSchema.parse(await this.local.source(toServiceContext(req), id(params)));
  }

  @Put('sources/:id')
  @RequirePermission('m3.source.manage')
  async configure(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m3SourceSchema.parse(
      await this.local.configure(toServiceContext(req), id(params), body),
    );
  }

  @Get('local-sources')
  @RequirePermission('m3.source.read')
  async localSources(@Req() req: unknown) {
    const items = await this.local.localSources(toServiceContext(req));
    return { items, total: items.length };
  }

  @Post('local-sources/:id/reviews')
  @RequirePermission('m3.local_source.review')
  async review(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m3LocalSourceReviewSchema.parse(
      await this.local.review(toServiceContext(req), id(params), body),
    );
  }
}
