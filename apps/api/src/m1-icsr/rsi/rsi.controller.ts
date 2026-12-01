/**
 * Endpoints de la RSI (monographies, `M1_ROUTES`) et des indicateurs de configuration (lot M1-34 :
 * toute route du catalogue a son contrôleur et sa garde). Lecture des indicateurs seulement : leur
 * modification passe par M0 (`/config-changes`, INT-15).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  M1_FEATURE_FLAGS,
  m1FlagsResponseSchema,
  rsiActivateBodySchema,
  rsiCreateBodySchema,
  rsiListQuerySchema,
  rsiTermsPutBodySchema,
  rsiViewSchema,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import type { M1Flags } from '../common/flags.js';
import { type M1FlagName } from '../common/flags.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { RsiRecord } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import type { M1Platform } from '../common/platform.js';
import type { RsiService } from './rsi.service.js';

const idParams = z.object({ id: z.string().uuid() });

const view = (r: RsiRecord) =>
  rsiViewSchema.parse({
    id: r.id,
    productId: r.productId,
    documentVersionId: r.documentVersionId,
    effectiveFrom: r.effectiveFrom,
    ...(r.effectiveTo ? { effectiveTo: r.effectiveTo } : {}),
    meddraVersion: r.meddraVersion,
    terms: r.terms,
    ...(r.approvedSignatureId ? { approvedSignatureId: r.approvedSignatureId } : {}),
  });

/** RSI et configuration. */
@Controller('api/v1/m1')
export class RsiController {
  constructor(
    @Inject(M1_TOKENS.rsi) private readonly rsi: RsiService,
    @Inject(M1_TOKENS.repository) private readonly repo: IcsrRepository,
    @Inject(M1_TOKENS.flags) private readonly flags: M1Flags,
    @Inject(M1_TOKENS.platform) private readonly p: M1Platform,
  ) {}

  private async assert(ctx: RequestContext, permission: string) {
    await this.p.authz.assert(ctx, permission);
  }

  @Get('rsi')
  @RequirePermission('m1.rsi.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const ctx = toServiceContext(req);
    await this.assert(ctx, 'm1.rsi.read');
    const q = rsiListQuerySchema.parse(query);
    const items = q.productId ? await this.repo.listRsi(q.productId as UUID) : [];
    const at = q.effectiveAt ? Date.parse(q.effectiveAt) : undefined;
    return {
      items: items
        .filter(
          (r) =>
            at === undefined ||
            (Date.parse(r.effectiveFrom) <= at &&
              (!r.effectiveTo || Date.parse(r.effectiveTo) > at)),
        )
        .map(view),
    };
  }

  @Post('rsi')
  @HttpCode(201)
  @RequirePermission('m1.rsi.manage')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return view(await this.rsi.create(toServiceContext(req), rsiCreateBodySchema.parse(body)));
  }

  @Put('rsi/:id/terms')
  @RequirePermission('m1.rsi.manage')
  async terms(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const b = rsiTermsPutBodySchema.parse(body);
    return view(
      await this.rsi.putTerms(
        toServiceContext(req),
        idParams.parse(params).id as UUID,
        b.terms,
        b.reason ?? 'rsi_terms',
      ),
    );
  }

  @Post('rsi/:id/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.rsi.manage')
  async challenge(@Param() params: unknown, @Req() req: unknown) {
    return this.rsi.activationChallenge(toServiceContext(req), idParams.parse(params).id as UUID);
  }

  @Post('rsi/:id/activate')
  @HttpCode(200)
  @RequirePermission('m1.rsi.manage')
  async activate(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const b = rsiActivateBodySchema.parse(body);
    return view(
      await this.rsi.activate(
        toServiceContext(req),
        idParams.parse(params).id as UUID,
        b.esign as never,
      ),
    );
  }

  @Get('config/flags')
  @RequirePermission('m1.config.read')
  async configFlags(@Req() req: unknown) {
    await this.assert(toServiceContext(req), 'm1.config.read');
    const flags = await Promise.all(
      M1_FEATURE_FLAGS.map(async (f) => {
        const value = await this.flags.value(f.specName as M1FlagName);
        return {
          key: f.key,
          value,
          prudentDefault: f.prudentDefault,
          isDefault: value === f.prudentDefault,
        };
      }),
    );
    return m1FlagsResponseSchema.parse({ flags });
  }
}
