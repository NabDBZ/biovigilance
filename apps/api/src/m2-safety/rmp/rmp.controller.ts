/**
 * Endpoints des PGR (`/api/v1/m2/rmps`, `/commitments`, lots M2-18 et M2-19).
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
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2IdParamsSchema,
  m2RmpCommitmentSchema,
  m2RmpSchema,
  m2SafetyConcernSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { CommitmentService } from './commitments/commitment.service.js';
import type { RmpService } from './rmp.service.js';

const idOf = (params: unknown) => parseInput(m2IdParamsSchema, params).id as UUID;

/** PGR, préoccupations et engagements. */
@Controller('api/v1/m2')
export class RmpController {
  constructor(
    @Inject(M2_TOKENS.rmps) private readonly rmps: RmpService,
    @Inject(M2_TOKENS.commitments) private readonly commitments: CommitmentService,
  ) {}

  @Get('rmps')
  @RequirePermission('m2.rmp.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.rmps.list(toServiceContext(req), query);
  }

  @Post('rmps')
  @RequirePermission('m2.rmp.edit')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m2RmpSchema.parse(await this.rmps.create(toServiceContext(req), body));
  }

  @Get('rmps/:id')
  @RequirePermission('m2.rmp.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.rmps.get(toServiceContext(req), idOf(params));
  }

  @Post('rmps/:id/documents')
  @RequirePermission('m2.rmp.edit')
  document(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.rmps.createDocument(toServiceContext(req), idOf(params), body);
  }

  @Post('rmps/:id/sign-challenge')
  @RequirePermission('m2.rmp.approve')
  challenge(@Param() params: unknown, @Req() req: unknown) {
    return this.rmps.signChallenge(toServiceContext(req), idOf(params));
  }

  @Post('rmps/:id/transition')
  @HttpCode(200)
  @RequirePermission('m2.rmp.edit')
  async transition(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2RmpSchema.parse(await this.rmps.transition(toServiceContext(req), idOf(params), body));
  }

  @Get('rmps/:id/concerns')
  @RequirePermission('m2.rmp.read')
  concerns(@Param() params: unknown, @Req() req: unknown) {
    return this.rmps.listConcerns(toServiceContext(req), idOf(params));
  }

  @Post('rmps/:id/concerns')
  @RequirePermission('m2.rmp.edit')
  async addConcern(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2SafetyConcernSchema.parse(
      await this.rmps.addConcern(toServiceContext(req), idOf(params), body),
    );
  }

  @Get('rmps/:id/commitments')
  @RequirePermission('m2.rmp.read')
  listCommitments(@Param() params: unknown, @Req() req: unknown) {
    return this.commitments.list(toServiceContext(req), idOf(params));
  }

  @Post('rmps/:id/commitments')
  @RequirePermission('m2.commitment.edit')
  async addCommitment(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2RmpCommitmentSchema.parse(
      await this.commitments.create(toServiceContext(req), idOf(params), body),
    );
  }

  @Patch('commitments/:id')
  @RequirePermission('m2.commitment.edit')
  async patchCommitment(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m2RmpCommitmentSchema.parse(
      await this.commitments.patch(toServiceContext(req), idOf(params), body),
    );
  }
}
