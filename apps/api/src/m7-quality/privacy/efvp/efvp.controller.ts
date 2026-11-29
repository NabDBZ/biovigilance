/**
 * Endpoints Loi 25 : EFVP (`/api/v1/m7/privacy/efvp`) et communications hors Québec
 * (`/privacy/transfers`), §7. Aucune suppression.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req, type Type } from '@nestjs/common';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { crudController } from '../../common/crud.controller.js';
import { M7_TOKENS } from '../../common/tokens.js';
import type { EfvpService } from './efvp.service.js';

const perms = { read: 'm7.efvp.manage', write: 'm7.efvp.manage' };

/** `/privacy/efvp` (liste, création, lecture, modification). */
export const EfvpCrudController = crudController('privacy/efvp', M7_TOKENS.efvp, perms);

/** Jeton du sous-service des flux (`EfvpService.transfers`). */
export const M7_TRANSFERS_TOKEN = 'biovigil:m7:TransfersService';

/** `/privacy/transfers`. */
export const TransfersController: Type = crudController(
  'privacy/transfers',
  M7_TRANSFERS_TOKEN,
  perms,
);

/** `POST /privacy/efvp/:id/approve`. */
@Controller('api/v1/m7/privacy/efvp')
export class EfvpApproveController {
  constructor(@Inject(M7_TOKENS.efvp) private readonly svc: EfvpService) {}

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('m7.efvp.manage')
  approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.approve(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }
}
