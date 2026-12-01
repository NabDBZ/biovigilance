/**
 * Endpoints des attributions de rôles (M0 §7.2 ; lot M0-13) : demande, approbation par une
 * seconde personne, révocation. Le contrôle fin (conditions ◐, séparation des tâches) est fait par
 * `RoleAssignmentService` avec la ressource ; la garde ne contrôle que l'endpoint.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m0Api } from '@biovigil/contracts';
import type { RoleAssignmentService } from '@biovigil/identity/authz';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { ROLE_ASSIGNMENT_SERVICE } from './tokens.js';

/** Attributions de rôles. */
@Controller('api/v1/m0/role-assignments')
export class RolesController {
  constructor(@Inject(ROLE_ASSIGNMENT_SERVICE) private readonly service: RoleAssignmentService) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('core.role.assign')
  async request(@Body() body: unknown, @Req() req: unknown) {
    const input = m0Api.roleAssignmentRequestBodySchema.parse(body);
    const view = await this.service.request(toServiceContext(req), input);
    return m0Api.roleAssignmentViewSchema.parse(view);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('core.role.approve')
  async approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    const view = await this.service.approve(toServiceContext(req), id, reason);
    return m0Api.roleAssignmentViewSchema.parse(view);
  }

  @Post(':id/revoke')
  @HttpCode(200)
  @RequirePermission('core.role.assign')
  async revoke(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    const view = await this.service.revoke(toServiceContext(req), id, reason);
    return m0Api.roleAssignmentViewSchema.parse(view);
  }
}
