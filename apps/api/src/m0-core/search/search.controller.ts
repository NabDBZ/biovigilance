/**
 * Endpoints de la recherche (M0 §7.2 ; lot M0-41) : recherche unifiée filtrée par ACL et
 * recherches sauvegardées (les siennes et les partagées).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { m0Api, searchHitSchema } from '@biovigil/contracts';
import {
  parseSearchQueryString,
  saveSearchBodySchema,
  type PrismaSearchService,
} from '@biovigil/search';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { CORE_SERVICE_TOKENS } from '../core.module/index.js';

/** Recherche unifiée. */
@Controller('api/v1/m0/search')
export class SearchController {
  constructor(@Inject(CORE_SERVICE_TOKENS.search) private readonly search: PrismaSearchService) {}

  @Get()
  @RequirePermission('core.search.use')
  async find(@Query() raw: unknown, @Req() req: unknown) {
    const { query, page } = parseSearchQueryString(raw);
    const result = await this.search.search(toServiceContext(req), query, page);
    return {
      ...result,
      items: result.items.map((h) => searchHitSchema.parse(h)),
    };
  }
}

/** Recherches sauvegardées. */
@Controller('api/v1/m0/saved-searches')
export class SavedSearchesController {
  constructor(@Inject(CORE_SERVICE_TOKENS.search) private readonly search: PrismaSearchService) {}

  @Get()
  @RequirePermission('core.search.use')
  async list(@Req() req: unknown) {
    return this.search.listSavedSearches(toServiceContext(req));
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('core.search.use')
  async create(@Body() body: unknown, @Req() req: unknown) {
    const input = saveSearchBodySchema.parse(body);
    return this.search.saveSearch(toServiceContext(req), input.name, input.query, input.shared);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('core.search.use')
  async remove(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    await this.search.deleteSavedSearch(toServiceContext(req), id);
  }
}
