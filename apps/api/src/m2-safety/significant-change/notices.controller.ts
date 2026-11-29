/**
 * Endpoints des avis de changement important (`/api/v1/m2/significant-change-notices`, M2-17).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { localeSchema } from '@biovigil/contracts';
import {
  m2DocumentCreatedSchema,
  m2IdParamsSchema,
  m2NoticeSchema,
  m2SubmissionCreatedSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { SignificantChangeService } from './notice.service.js';

const documentBody = z.object({ language: localeSchema.default('fr') }).strict();

/** Avis de changement important. */
@Controller('api/v1/m2')
export class NoticesController {
  constructor(@Inject(M2_TOKENS.notices) private readonly svc: SignificantChangeService) {}

  @Get('significant-change-notices')
  @RequirePermission('m2.report.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), query);
  }

  @Post('significant-change-notices')
  @RequirePermission('m2.notice.edit')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2NoticeSchema.parse(await this.svc.createFromApi(toServiceContext(req), body));
  }

  @Get('significant-change-notices/:id')
  @RequirePermission('m2.report.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2NoticeSchema.parse(await this.svc.get(toServiceContext(req), id as UUID));
  }

  @Post('significant-change-notices/:id/document')
  @RequirePermission('m2.notice.edit')
  async document(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    const { language } = parseInput(documentBody, body ?? {});
    return m2DocumentCreatedSchema.parse(
      await this.svc.createDocument(toServiceContext(req), id as UUID, language),
    );
  }

  @Post('significant-change-notices/:id/submit')
  @RequirePermission('m2.submission.transmit')
  async submit(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2SubmissionCreatedSchema.parse(
      await this.svc.submit(toServiceContext(req), id as UUID, body ?? {}),
    );
  }
}
