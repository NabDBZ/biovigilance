/**
 * `/api/v1/m4/shortages`, `/discontinuations`, `/no-sale-watch`, `/authority-requests` (M4 §7 ;
 * lot M4-13).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m4IdParamsSchema, m4ShortageUpdateParamsSchema } from '@biovigil/contracts/m4';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../../common/tokens.js';
import type { M4Services } from '../../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Pénuries, cessations, absence de vente, demandes des autorités. */
@Controller('api/v1/m4')
export class ShortagesController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Get('shortage-signals')
  @RequirePermission('m4.shortage.read')
  async signals(@Req() req: unknown) {
    return { items: await this.s.forecast.signals(toServiceContext(req)) };
  }

  @Get('shortages')
  @RequirePermission('m4.shortage.read')
  async list(@Req() req: unknown) {
    return { items: await this.s.shortages.list(toServiceContext(req)) };
  }

  @Post('shortages')
  @HttpCode(201)
  @RequirePermission('m4.shortage.manage')
  confirm(@Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.confirm(toServiceContext(req), body);
  }

  @Get('shortages/:id')
  @RequirePermission('m4.shortage.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.shortages.get(toServiceContext(req), idOf(p));
  }

  @Post('shortages/:id/dismiss/challenge')
  @HttpCode(200)
  @RequirePermission('m4.shortage.dismiss')
  dismissChallenge(
    @Param() p: unknown,
    @Body() body: { justification: string },
    @Req() req: unknown,
  ) {
    return this.s.shortages.dismissChallenge(toServiceContext(req), idOf(p), body.justification);
  }

  @Post('shortages/:id/dismiss')
  @HttpCode(200)
  @RequirePermission('m4.shortage.dismiss')
  dismiss(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.dismiss(toServiceContext(req), idOf(p), body);
  }

  @Post('shortages/:id/posting')
  @HttpCode(200)
  @RequirePermission('m4.shortage.post')
  posting(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.posting(toServiceContext(req), idOf(p), body);
  }

  @Post('shortages/:id/updates')
  @HttpCode(201)
  @RequirePermission('m4.shortage.manage')
  update(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.addUpdate(toServiceContext(req), idOf(p), body);
  }

  @Post('shortages/:id/updates/:uid/posting')
  @HttpCode(200)
  @RequirePermission('m4.shortage.post')
  postUpdate(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, uid } = m4ShortageUpdateParamsSchema.parse(p);
    return this.s.shortages.postUpdate(toServiceContext(req), id as UUID, uid as UUID, body);
  }

  @Get('shortages/:id/hps-payload')
  @RequirePermission('m4.shortage.read')
  hps(@Param() p: unknown, @Query() q: { lang?: string }, @Req() req: unknown) {
    return this.s.shortages.hpsPayload(
      toServiceContext(req),
      idOf(p),
      q.lang === 'en' ? 'en' : 'fr',
    );
  }

  @Post('discontinuations/challenge')
  @HttpCode(200)
  @RequirePermission('m4.discontinuation.manage')
  discontinuationChallenge(@Body() body: Record<string, unknown>, @Req() req: unknown) {
    return this.s.shortages.discontinuationChallenge(toServiceContext(req), body);
  }

  @Post('discontinuations')
  @HttpCode(201)
  @RequirePermission('m4.discontinuation.manage')
  discontinue(@Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.decideDiscontinuation(toServiceContext(req), body);
  }

  @Post('discontinuations/:id/posting')
  @HttpCode(200)
  @RequirePermission('m4.discontinuation.manage')
  postDiscontinuation(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.postDiscontinuation(toServiceContext(req), idOf(p), body);
  }

  @Post('discontinuations/:id/minister-notice')
  @HttpCode(200)
  @RequirePermission('m4.discontinuation.manage')
  ministerNotice(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.ministerNotice(toServiceContext(req), idOf(p), body);
  }

  @Get('no-sale-watch')
  @RequirePermission('m4.shortage.read')
  async noSale(@Req() req: unknown) {
    return { items: await this.s.shortages.noSaleWatch(toServiceContext(req)) };
  }

  @Post('authority-requests')
  @HttpCode(201)
  @RequirePermission('m4.authority_request.respond')
  authority(@Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.authorityRequest(toServiceContext(req), body);
  }

  /** Avis RAMQ et clients (REQ-M4-035) : permission contrôlée par le service selon le dossier. */
  @Post('stakeholder-notices')
  @HttpCode(201)
  @RequireAccess('session')
  stakeholderNotices(@Body() body: unknown, @Req() req: unknown) {
    return this.s.notices.notify(toServiceContext(req), body);
  }

  @Post('authority-requests/:id/respond')
  @HttpCode(200)
  @RequirePermission('m4.authority_request.respond')
  respond(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.shortages.respondToAuthority(toServiceContext(req), idOf(p), body ?? {});
  }
}
