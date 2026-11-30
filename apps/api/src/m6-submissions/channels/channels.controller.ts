/**
 * Canaux hors CESG (lots M6-17 à M6-19) : assistance d'un envoi manuel.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Param, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m6IdParamsSchema } from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM6Input } from '../common/platform.js';
import { M6_TOKENS } from '../common/tokens.js';
import type { OffCesgChannelService } from './off-cesg.service.js';

/** Assistance des envois hors CESG. */
@Controller('api/v1/m6')
export class OffCesgController {
  constructor(@Inject(M6_TOKENS.offCesg) private readonly offCesg: OffCesgChannelService) {}

  @Get('transmissions/:id/assistance')
  @RequirePermission('m6.transmission.read')
  assistance(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseM6Input(m6IdParamsSchema, params);
    return this.offCesg.assistance(toServiceContext(req), id as UUID);
  }
}
