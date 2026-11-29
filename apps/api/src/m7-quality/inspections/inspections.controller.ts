/**
 * Endpoints des inspections (`/api/v1/m7/inspections`, `/inspections/:id/requests`,
 * `/inspections/:id/observations`, `/inspector-requests/:id/provide`, §7).
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { crudController, subController } from '../common/crud.controller.js';
import { M7_TOKENS } from '../common/tokens.js';
import type { InspectionsService } from './inspections.service.js';

const perms = { read: 'm7.inspection.manage', write: 'm7.inspection.manage' };

/** `/inspections`. */
export const InspectionsController = crudController('inspections', M7_TOKENS.inspections, perms);

/** `/inspections/:id/requests`. */
export const InspectorRequestsController = subController(
  'inspections',
  'requests',
  M7_TOKENS.inspections,
  'requests',
  perms,
);

/** `/inspections/:id/observations`. */
export const ObservationsController = subController(
  'inspections',
  'observations',
  M7_TOKENS.inspections,
  'observations',
  perms,
);

/** `POST /inspector-requests/:id/provide`. */
@Controller('api/v1/m7/inspector-requests')
export class ProvideRequestController {
  constructor(@Inject(M7_TOKENS.inspections) private readonly svc: InspectionsService) {}

  @Post(':id/provide')
  @HttpCode(200)
  @RequirePermission('m7.inspection.manage')
  provide(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.svc.provide(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
  }
}
