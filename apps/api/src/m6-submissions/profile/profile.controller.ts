/**
 * Profil de l'entreprise, contacts, dossiers et demandes de numéro de dossier (lot M6-03).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m6IdParamsSchema, m6ReasonBodySchema } from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM6Input } from '../common/platform.js';
import { M6_TOKENS } from '../common/tokens.js';
import type { DossierService } from '../dossiers/dossier.service.js';
import type { ProfileService } from './profile.service.js';

const idOf = (params: unknown) => parseM6Input(m6IdParamsSchema, params).id as UUID;

/** Profil, contacts et dossiers. */
@Controller('api/v1/m6')
export class ProfileController {
  constructor(
    @Inject(M6_TOKENS.profile) private readonly profile: ProfileService,
    @Inject(M6_TOKENS.dossiers) private readonly dossiers: DossierService,
  ) {}

  @Get('company-profile')
  @RequirePermission('m6.profile.read')
  get(@Req() req: unknown) {
    return this.profile.get(toServiceContext(req));
  }

  @Put('company-profile')
  @RequirePermission('m6.profile.manage')
  update(@Body() body: unknown, @Req() req: unknown) {
    return this.profile.update(toServiceContext(req), body);
  }

  @Post('company-profile/contacts')
  @RequirePermission('m6.profile.manage')
  createContact(@Body() body: unknown, @Req() req: unknown) {
    return this.profile.createContact(toServiceContext(req), body);
  }

  @Patch('company-profile/contacts/:id')
  @RequirePermission('m6.profile.manage')
  updateContact(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.profile.updateContact(toServiceContext(req), idOf(params), body);
  }

  @Delete('company-profile/contacts/:id')
  @HttpCode(204)
  @RequirePermission('m6.profile.manage')
  async deleteContact(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { reason } = parseM6Input(m6ReasonBodySchema, body);
    await this.profile.deleteContact(toServiceContext(req), idOf(params), reason);
  }

  @Get('dossiers')
  @RequirePermission('m6.profile.read')
  listDossiers(@Query() query: unknown, @Req() req: unknown) {
    return this.dossiers.list(toServiceContext(req), query);
  }

  @Post('dossiers')
  @RequirePermission('m6.dossier.manage')
  createDossier(@Body() body: unknown, @Req() req: unknown) {
    return this.dossiers.create(toServiceContext(req), body);
  }

  @Get('dossiers/:id')
  @RequirePermission('m6.profile.read')
  getDossier(@Param() params: unknown, @Req() req: unknown) {
    return this.dossiers.get(toServiceContext(req), idOf(params));
  }

  @Get('dossier-id-requests')
  @RequirePermission('m6.profile.read')
  listRequests(@Query() query: unknown, @Req() req: unknown) {
    return this.dossiers.listRequests(toServiceContext(req), query);
  }

  @Post('dossier-id-requests')
  @RequirePermission('m6.dossier.manage')
  requestDossierId(@Body() body: unknown, @Req() req: unknown) {
    return this.dossiers.requestDossierId(toServiceContext(req), body);
  }

  @Post('dossier-id-requests/:id/assign')
  @HttpCode(200)
  @RequirePermission('m6.dossier.manage')
  assign(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.dossiers.assign(toServiceContext(req), idOf(params), body);
  }
}
