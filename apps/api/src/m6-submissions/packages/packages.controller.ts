/**
 * Préparation des paquets (lots M6-06 à M6-11) : import du XML REP, détail, validation,
 * acceptation d'un avertissement, historique des validations.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m6FindingParamsSchema, m6IdParamsSchema } from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM6Input } from '../common/platform.js';
import { M6_TOKENS } from '../common/tokens.js';
import type { RepXmlService } from './rep.service.js';
import type { ValidationService } from './validation.service.js';

const idOf = (params: unknown) => parseM6Input(m6IdParamsSchema, params).id as UUID;

/** Préparation des paquets. */
@Controller('api/v1/m6')
export class PackagesController {
  constructor(
    @Inject(M6_TOKENS.rep) private readonly rep: RepXmlService,
    @Inject(M6_TOKENS.validation) private readonly validation: ValidationService,
  ) {}

  @Get('packages/:id')
  @RequirePermission('m6.submission.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.validation.get(toServiceContext(req), idOf(params));
  }

  @Get('packages/:id/validation-runs')
  @RequirePermission('m6.submission.read')
  runs(@Param() params: unknown, @Req() req: unknown) {
    return this.validation.runs(toServiceContext(req), idOf(params));
  }

  @Post('packages/:id/validate')
  @HttpCode(200)
  @RequirePermission('m6.package.prepare')
  validate(@Param() params: unknown, @Req() req: unknown) {
    return this.validation.validate(toServiceContext(req), idOf(params));
  }

  @Post('packages/:id/findings/:findingId/accept')
  @HttpCode(200)
  @RequirePermission('m6.finding.accept')
  accept(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, findingId } = parseM6Input(m6FindingParamsSchema, params);
    return this.validation.accept(toServiceContext(req), id as UUID, findingId as UUID, body);
  }

  @Post('packages/:id/rep-xml')
  @HttpCode(200)
  @RequirePermission('m6.package.prepare')
  importRep(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.rep.import(toServiceContext(req), idOf(params), body);
  }
}
