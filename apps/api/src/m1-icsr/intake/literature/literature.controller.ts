/**
 * `POST /api/v1/m1/cases/from-literature` (lot M1-38, compte de service de M3).
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M1_LITERATURE_TOKENS } from './literature.providers.js';
import type { LiteratureCaseService } from './literature.service.js';

/** Création depuis la littérature. */
@Controller('api/v1/m1/cases')
export class LiteratureController {
  constructor(
    @Inject(M1_LITERATURE_TOKENS.service) private readonly literature: LiteratureCaseService,
  ) {}

  @Post('from-literature')
  @HttpCode(201)
  @RequirePermission('m1.case.create_from_literature')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return this.literature.create(toServiceContext(req), body);
  }
}
