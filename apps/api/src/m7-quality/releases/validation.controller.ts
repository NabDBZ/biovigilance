/**
 * Endpoints de validation de M7 (`/api/v1/m7`, §7) : registre des REQ, cas de test, versions,
 * matrice, barrière de mise en production, signature du VSR, qualification des connecteurs.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { m7ChannelParamsSchema, m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { ValidationService } from './validation.service.js';

/** Validation du système. */
@Controller('api/v1/m7')
export class ValidationController {
  constructor(@Inject(M7_TOKENS.validation) private readonly svc: ValidationService) {}

  @Post('requirements/sync')
  @HttpCode(200)
  @RequirePermission('m7.ci.sync')
  syncRequirements(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.syncRequirements(toServiceContext(req), body);
  }

  @Get('requirements')
  @RequirePermission('m7.validation.read')
  listRequirements(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.listRequirements(toServiceContext(req), query);
  }

  @Post('tests/sync')
  @HttpCode(200)
  @RequirePermission('m7.ci.sync')
  syncTests(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.syncTests(toServiceContext(req), body);
  }

  @Post('releases')
  @HttpCode(201)
  @RequirePermission('m7.ci.sync')
  createRelease(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.createRelease(toServiceContext(req), body);
  }

  @Post('releases/:id/traceability')
  @HttpCode(201)
  @RequirePermission('m7.ci.sync')
  traceability(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m7IdParamsSchema.parse(params);
    return this.svc.generateTraceability(toServiceContext(req), id);
  }

  @Get('releases/:id/gate')
  @RequirePermission('m7.release.gate')
  gate(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m7IdParamsSchema.parse(params);
    return this.svc.gate(toServiceContext(req), id);
  }

  @Post('releases/:id/vsr/sign')
  @HttpCode(200)
  @RequirePermission('m7.vsr.approve')
  signVsr(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m7IdParamsSchema.parse(params);
    return this.svc.signVsr(toServiceContext(req), id, body);
  }

  @Post('connectors/:channel/qualify')
  @HttpCode(200)
  @RequirePermission('m7.connector.qualify')
  qualify(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { channel } = m7ChannelParamsSchema.parse(params);
    return this.svc.qualifyConnector(toServiceContext(req), channel, body);
  }
}
