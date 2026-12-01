/**
 * Endpoint des dossiers de suivi (`GET /api/v1/m7/dossiers`).
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { DossiersService } from './dossiers.service.js';

/** Dossiers. */
@Controller('api/v1/m7/dossiers')
export class DossiersController {
  constructor(@Inject(M7_TOKENS.dossiers) private readonly svc: DossiersService) {}

  @Get()
  @RequirePermission('m7.validation.read')
  list(@Query() q: unknown, @Req() req: unknown) {
    return this.svc.list(toServiceContext(req), q);
  }
}
