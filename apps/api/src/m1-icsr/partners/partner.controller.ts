/**
 * Endpoints des partenaires (lot M1-29) : conditions d'entente, échanges, réconciliations
 * (catalogue `M1_ROUTES`) et, hors catalogue, listes des échanges et des réconciliations et signature
 * du rapport (demande de contrat jointe).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { caseIdParamsSchema, partnerParamsSchema } from '@biovigil/contracts/m1';
import { esignProofSchema } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { M1_PARTNER_TOKENS } from './partner.providers.js';
import type { PartnerService } from './partner.service.js';

const idParams = z.object({ id: z.string().uuid() });

/** Partenaires et concédants. */
@Controller('api/v1/m1')
export class PartnerController {
  constructor(@Inject(M1_PARTNER_TOKENS.service) private readonly partners: PartnerService) {}

  @Get('partners/:id/sdea-terms')
  @RequirePermission('m1.sdea_terms.read')
  async terms(@Param() params: unknown, @Req() req: unknown) {
    return this.partners.getTerms(toServiceContext(req), partnerParamsSchema.parse(params).id);
  }

  @Post('partners/:id/sdea-terms/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.sdea_terms.manage')
  async termsChallenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.partners.termsChallenge(
      toServiceContext(req),
      partnerParamsSchema.parse(params).id,
      body,
    );
  }

  @Put('partners/:id/sdea-terms')
  @RequirePermission('m1.sdea_terms.manage')
  async putTerms(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.partners.putTerms(
      toServiceContext(req),
      partnerParamsSchema.parse(params).id,
      body,
    );
  }

  @Post('cases/:id/exchanges')
  @HttpCode(201)
  @RequirePermission('m1.partner_exchange.create')
  async exchange(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.partners.createExchange(
      toServiceContext(req),
      caseIdParamsSchema.parse(params).id,
      body,
    );
  }

  @Get('partners/:id/exchanges')
  @RequirePermission('m1.partner_exchange.read')
  async exchanges(@Param() params: unknown, @Req() req: unknown) {
    return this.partners.listExchanges(toServiceContext(req), partnerParamsSchema.parse(params).id);
  }

  @Post('partners/:id/reconciliations')
  @HttpCode(201)
  @RequirePermission('m1.reconciliation.run')
  async reconcile(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.partners.reconcile(
      toServiceContext(req),
      partnerParamsSchema.parse(params).id,
      body,
    );
  }

  @Get('partners/:id/reconciliations')
  @RequirePermission('m1.reconciliation.run')
  async reconciliations(@Param() params: unknown, @Req() req: unknown) {
    return this.partners.listReconciliations(
      toServiceContext(req),
      partnerParamsSchema.parse(params).id,
    );
  }

  @Post('partners/reconciliations/:id/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.sdea_terms.manage')
  async reconciliationChallenge(@Param() params: unknown, @Req() req: unknown) {
    return this.partners.reconciliationChallenge(
      toServiceContext(req),
      idParams.parse(params).id as never,
    );
  }

  @Post('partners/reconciliations/:id/sign')
  @HttpCode(200)
  @RequirePermission('m1.sdea_terms.manage')
  async signReconciliation(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { esign } = z.object({ esign: esignProofSchema }).strict().parse(body);
    return this.partners.signReconciliation(
      toServiceContext(req),
      idParams.parse(params).id as never,
      esign as never,
    );
  }
}
