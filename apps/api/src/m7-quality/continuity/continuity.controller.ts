/**
 * Endpoints de continuité (`/api/v1/m7/continuity/...`, §7).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Req } from '@nestjs/common';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { ContinuityService } from './continuity.service.js';

const id = (params: unknown) => m7IdParamsSchema.parse(params).id;

/** Continuité. */
@Controller('api/v1/m7/continuity')
export class ContinuityController {
  constructor(@Inject(M7_TOKENS.continuity) private readonly svc: ContinuityService) {}

  @Get('activations')
  @RequirePermission('m7.validation.read')
  list(@Req() req: unknown) {
    return this.svc.list(toServiceContext(req));
  }

  @Post('activations')
  @HttpCode(201)
  @RequirePermission('m7.continuity.manage')
  activate(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.activate(toServiceContext(req), body);
  }

  @Patch('activations/:id/close')
  @RequirePermission('m7.continuity.manage')
  close(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.close(toServiceContext(req), id(p), body);
  }

  @Post('activations/:id/retro-entries')
  @HttpCode(201)
  @RequirePermission('m7.continuity.manage')
  retro(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.recordRetro(toServiceContext(req), id(p), body);
  }

  @Get('activations/:id/retro-entries')
  @RequirePermission('m7.validation.read')
  listRetro(@Param() p: unknown, @Req() req: unknown) {
    return this.svc.listRetro(toServiceContext(req), id(p));
  }

  @Post('retro-entries/:id/verify')
  @HttpCode(200)
  @RequirePermission('m7.continuity.manage')
  verify(@Param() p: unknown, @Req() req: unknown) {
    return this.svc.verifyRetro(toServiceContext(req), id(p));
  }

  @Post('activations/:id/reconciliation')
  @HttpCode(200)
  @RequirePermission('m7.continuity.manage')
  reconcile(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.signReconciliation(toServiceContext(req), id(p), body);
  }

  @Post('tests')
  @HttpCode(201)
  @RequirePermission('m7.continuity.manage')
  test(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.recordTest(toServiceContext(req), body);
  }

  @Get('offline-kit')
  @RequirePermission('m7.offline_kit.read')
  kit(@Req() req: unknown) {
    return this.svc.offlineKit(toServiceContext(req));
  }
}
