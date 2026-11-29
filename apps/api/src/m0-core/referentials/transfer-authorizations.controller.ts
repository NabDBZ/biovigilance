/**
 * Endpoints des autorisations de communication hors Québec (Loi 25 art. 17 ; M0 §7.2 ; lot
 * M0-42) : liste, enregistrement (EFVP + entente), fin anticipée motivée.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { m0Api, pageRequestQuerySchema } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { TransferAuthorizationService } from './transfer-authorization.service.js';
import { TRANSFER_AUTHORIZATION_SERVICE } from './tokens.js';

/** Autorisations de communication hors Québec. */
@Controller('api/v1/m0/transfer-authorizations')
export class TransferAuthorizationsController {
  constructor(
    @Inject(TRANSFER_AUTHORIZATION_SERVICE)
    private readonly transfers: TransferAuthorizationService,
  ) {}

  @Get()
  @RequirePermission('core.transfer_authorization.manage')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const { cursor, limit } = pageRequestQuerySchema.parse(query);
    return this.transfers.list(toServiceContext(req), {
      ...(cursor ? { cursor } : {}),
      ...(limit ? { limit } : {}),
    });
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('core.transfer_authorization.manage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m0Api.dataTransferAuthorizationViewSchema.parse(
      await this.transfers.create(toServiceContext(req), body),
    );
  }

  @Post(':id/end')
  @HttpCode(200)
  @RequirePermission('core.transfer_authorization.manage')
  async end(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return m0Api.dataTransferAuthorizationViewSchema.parse(
      await this.transfers.end(toServiceContext(req), id, body),
    );
  }
}
