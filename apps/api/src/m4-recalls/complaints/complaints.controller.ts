/**
 * `/api/v1/m4/complaints` et `/api/v1/m4/hha` (M4 §7 ; lots M4-05, M4-06). La garde contrôle la
 * permission d'endpoint ; le service contrôle la ressource, l'état et la signature.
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
import { m4ComplaintSchema, m4HhaSchema, m4IdParamsSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../common/tokens.js';
import type { M4Services } from '../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Plaintes qualité. */
@Controller('api/v1/m4/complaints')
export class ComplaintsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('m4.complaint.create')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m4ComplaintSchema.parse(await this.s.complaints.create(toServiceContext(req), body));
  }

  @Get()
  @RequirePermission('m4.complaint.read')
  async list(@Query() q: { status?: string }, @Req() req: unknown) {
    const rows = await this.s.complaints.list(
      toServiceContext(req),
      q.status ? { status: q.status } : {},
    );
    return { items: rows.map((r) => m4ComplaintSchema.parse(r)) };
  }

  @Get(':id')
  @RequirePermission('m4.complaint.read')
  async get(@Param() p: unknown, @Req() req: unknown) {
    return m4ComplaintSchema.parse(await this.s.complaints.get(toServiceContext(req), idOf(p)));
  }

  @Post(':id/triage')
  @HttpCode(200)
  @RequirePermission('m4.complaint.triage')
  async triage(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4ComplaintSchema.parse(
      await this.s.complaints.triage(toServiceContext(req), idOf(p), body),
    );
  }

  @Post(':id/licensor-notice')
  @HttpCode(200)
  @RequirePermission('m4.complaint.notify_licensor')
  async licensorNotice(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4ComplaintSchema.parse(
      await this.s.complaints.licensorNotice(toServiceContext(req), idOf(p), body),
    );
  }

  @Post(':id/licensor-response')
  @HttpCode(200)
  @RequirePermission('m4.complaint.notify_licensor')
  async licensorResponse(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4ComplaintSchema.parse(
      await this.s.complaints.licensorResponse(toServiceContext(req), idOf(p), body),
    );
  }

  @Post(':id/capa')
  @HttpCode(200)
  @RequirePermission('m4.complaint.notify_licensor')
  async capa(
    @Param() p: unknown,
    @Body() body: { rootCause: string; capaRef: string },
    @Req() req: unknown,
  ) {
    return m4ComplaintSchema.parse(
      await this.s.complaints.defineCapa(toServiceContext(req), idOf(p), body),
    );
  }

  @Post(':id/close/challenge')
  @HttpCode(200)
  @RequirePermission('m4.complaint.close')
  closeChallenge(@Param() p: unknown, @Req() req: unknown) {
    return this.s.complaints.closeChallenge(toServiceContext(req), idOf(p));
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequirePermission('m4.complaint.close')
  async close(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4ComplaintSchema.parse(
      await this.s.complaints.close(toServiceContext(req), idOf(p), body),
    );
  }
}

/** Évaluations des risques pour la santé. */
@Controller('api/v1/m4/hha')
export class HhaController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('m4.hha.edit')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m4HhaSchema.parse(await this.s.hha.create(toServiceContext(req), body));
  }

  @Get(':id')
  @RequirePermission('m4.hha.read')
  async get(@Param() p: unknown, @Req() req: unknown) {
    return m4HhaSchema.parse(await this.s.hha.get(toServiceContext(req), idOf(p)));
  }

  @Patch(':id')
  @RequirePermission('m4.hha.edit')
  async patch(
    @Param() p: unknown,
    @Body() body: { reason?: string } & Record<string, unknown>,
    @Req() req: unknown,
  ) {
    const { reason, ...rest } = body ?? {};
    return m4HhaSchema.parse(
      await this.s.hha.patch(toServiceContext(req), idOf(p), rest, reason ?? ''),
    );
  }

  @Post(':id/decide/challenge')
  @HttpCode(200)
  @RequirePermission('m4.hha.decide')
  decideChallenge(@Param() p: unknown, @Body() body: Record<string, unknown>, @Req() req: unknown) {
    return this.s.hha.decisionChallenge(toServiceContext(req), idOf(p), body);
  }

  @Post(':id/decide')
  @HttpCode(200)
  @RequirePermission('m4.hha.decide')
  async decide(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const out = await this.s.hha.decide(toServiceContext(req), idOf(p), body);
    return { hha: m4HhaSchema.parse(out.hha), recallId: out.recallId };
  }
}
