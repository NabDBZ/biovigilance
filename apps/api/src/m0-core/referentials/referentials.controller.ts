/**
 * Endpoints des référentiels (M0 §7.2 ; lot M0-42) : liste, consultation, création, modification
 * (motif), suppression logique (motif), statut du DIN, désignations datées, ententes des
 * partenaires. La garde contrôle l'endpoint ; le service contrôle la ressource (conditions ◐).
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
  Query,
  Req,
} from '@nestjs/common';
import { BiovigilError, m0Api } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { PrismaReferentialService } from './referential.service.js';
import { REFERENTIAL_SERVICE } from './tokens.js';

const R = m0Api.referentials;

/** Référentiels. */
@Controller('api/v1/m0/referentials')
export class ReferentialsController {
  constructor(
    @Inject(REFERENTIAL_SERVICE) private readonly referentials: PrismaReferentialService,
  ) {}

  @Get('partner/:id/agreements')
  @RequirePermission('core.referential.read')
  async agreements(@Param() params: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return (await this.referentials.listAgreements(id)).map((a) =>
      R.partnerAgreementViewSchema.parse(a),
    );
  }

  @Post('partner/:id/agreements')
  @HttpCode(201)
  @RequirePermission('core.referential.write')
  async addAgreement(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return R.partnerAgreementViewSchema.parse(
      await this.referentials.addAgreement(toServiceContext(req), id, body),
    );
  }

  @Post('presentation/:id/din-status')
  @HttpCode(200)
  @RequirePermission('core.referential.write')
  async dinStatus(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = R.dinStatusChangeBodySchema.parse(body);
    return this.referentials.changeDinStatus(toServiceContext(req), id, input);
  }

  @Post('person/:id/designations')
  @HttpCode(201)
  @RequirePermission('core.referential.write')
  async designate(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.referentials.addDesignation(toServiceContext(req), id, body);
  }

  @Post('person/:id/designations/:designationId/end')
  @HttpCode(200)
  @RequirePermission('core.referential.write')
  async endDesignation(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, designationId } = R.designationParamsSchema.parse(params);
    return this.referentials.endDesignation(toServiceContext(req), id, designationId, body);
  }

  @Get(':kind')
  @RequirePermission('core.referential.read')
  async list(@Param() params: unknown, @Query() query: unknown) {
    const { kind } = m0Api.referentialKindParamsSchema.parse(params);
    const { cursor, limit, ...filter } = R.referentialListQuerySchema.parse(query);
    return this.referentials.list(kind, filter, {
      ...(cursor ? { cursor } : {}),
      ...(limit ? { limit } : {}),
    });
  }

  @Get(':kind/:id')
  @RequirePermission('core.referential.read')
  async get(@Param() params: unknown) {
    const { kind, id } = m0Api.referentialItemParamsSchema.parse(params);
    return this.referentials.get(kind, id);
  }

  @Post(':kind')
  @HttpCode(201)
  @RequirePermission('core.referential.write')
  async create(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { kind } = m0Api.referentialKindParamsSchema.parse(params);
    const { data, reason } = m0Api.referentialWriteBodySchema.parse(body);
    const ctx = toServiceContext(req);
    const requested = (data as { id?: unknown }).id;
    if (requested !== undefined) {
      throw new BiovigilError('VALIDATION', 'errors.referentials.id_not_allowed_on_create');
    }
    const { id } = await this.referentials.upsert(ctx, kind, data, reason);
    return this.referentials.get(kind, id);
  }

  @Patch(':kind/:id')
  @HttpCode(200)
  @RequirePermission('core.referential.write')
  async update(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { kind, id } = m0Api.referentialItemParamsSchema.parse(params);
    const { data, reason } = m0Api.referentialWriteBodySchema.parse(body);
    await this.referentials.get(kind, id);
    await this.referentials.upsert(toServiceContext(req), kind, { ...data, id }, reason);
    return this.referentials.get(kind, id);
  }

  @Delete(':kind/:id')
  @HttpCode(204)
  @RequirePermission('core.referential.write')
  async remove(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { kind, id } = m0Api.referentialItemParamsSchema.parse(params);
    const { reason } = R.referentialDeleteBodySchema.parse(body ?? {});
    await this.referentials.softDelete(toServiceContext(req), kind, id, reason);
  }
}
