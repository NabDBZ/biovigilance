/**
 * Endpoints des messages E2B (lot M1-27, catalogue `M1_ROUTES`) : génération et validation,
 * lecture, téléchargement audité du XML, défi `submitted`, signature et demande de soumission.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  caseIdParamsSchema,
  caseVersionParamsSchema,
  m1SignChallengeResultSchema,
  messageGenerateBodySchema,
  messageListQuerySchema,
  messageListResultSchema,
  messageSubmitBodySchema,
  messageSubmitResultSchema,
  messageViewSchema,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import type { IcsrSubmissionService } from './submission.service.js';
import { M1_SUBMISSION_TOKENS } from './submission.providers.js';

const idParams = z.object({ id: z.string().uuid() });

/** Messages E2B. */
@Controller('api/v1/m1')
export class SubmissionController {
  constructor(
    @Inject(M1_SUBMISSION_TOKENS.submission) private readonly service: IcsrSubmissionService,
  ) {}

  @Post('cases/:id/versions/:v/messages')
  @HttpCode(201)
  @RequirePermission('m1.message.generate')
  async generate(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const input = messageGenerateBodySchema.parse(body ?? {});
    return messageViewSchema.parse(
      await this.service.generate(toServiceContext(req), id, v, { destination: input.destination }),
    );
  }

  @Get('cases/:id/messages')
  @RequirePermission('m1.message.read')
  async list(@Param() params: unknown, @Req() req: unknown) {
    const { id } = caseIdParamsSchema.parse(params);
    return (await this.service.listForCase(toServiceContext(req), id)).map((m) =>
      messageViewSchema.parse(m),
    );
  }

  @Get('messages')
  @RequirePermission('m1.message.read')
  async listAll(@Query() query: unknown, @Req() req: unknown) {
    const q = messageListQuerySchema.parse(query ?? {});
    const items = await this.service.list(toServiceContext(req), {
      ...(q.status ? { status: q.status.split(',') } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
    return messageListResultSchema.parse({ items });
  }

  @Get('messages/:id')
  @RequirePermission('m1.message.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = idParams.parse(params);
    return messageViewSchema.parse(await this.service.view(toServiceContext(req), id as UUID));
  }

  @Post('messages/:id/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.message.submit')
  async challenge(@Param() params: unknown, @Req() req: unknown) {
    const { id } = idParams.parse(params);
    return m1SignChallengeResultSchema.parse(
      await this.service.submitChallenge(toServiceContext(req), id as UUID),
    );
  }

  @Post('messages/:id/submit')
  @HttpCode(200)
  @RequirePermission('m1.message.submit')
  async submit(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = idParams.parse(params);
    const input = messageSubmitBodySchema.parse(body);
    return messageSubmitResultSchema.parse(
      await this.service.submit(toServiceContext(req), id as UUID, input),
    );
  }
}
