/**
 * `POST /api/v1/m6/submissions` (INT-02) et lecture d'une soumission. La garde contrôle la
 * permission `m6.submission.request` (comptes de service des modules amont ; `regulatory_affairs`
 * pour `sourceModule = m6`) ; le service contrôle l'appelant, l'idempotence et les références.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m6CreateSubmissionResponseSchema,
  m6IdParamsSchema,
  m6SubmissionViewSchema,
} from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { M6Store } from '../store/store.js';
import type { SubmissionService } from './submission.service.js';
import { submissionView } from './views.js';

interface StatusReply {
  status(code: number): unknown;
}

/** Soumissions (INT-02). */
@Controller('api/v1/m6')
export class SubmissionsController {
  constructor(
    @Inject(M6_TOKENS.submissions) private readonly submissions: SubmissionService,
    @Inject(M6_TOKENS.store) private readonly store: M6Store,
  ) {}

  @Post('submissions')
  @RequirePermission('m6.submission.request')
  async create(
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: StatusReply,
  ) {
    const out = await this.submissions.request(toServiceContext(req), body);
    reply.status(out.status);
    return m6CreateSubmissionResponseSchema.parse(out.body);
  }

  @Get('submissions/:id')
  @RequirePermission('m6.submission.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const { submission, request } = await this.submissions.get(toServiceContext(req), id as UUID);
    const current = (await this.store.listPackages(submission.id)).at(-1);
    const latest = (await this.store.listTransmissions({ submissionId: submission.id })).at(-1);
    return m6SubmissionViewSchema.parse(
      submissionView(submission, request, {
        deliveryMode: request.deliveryMode,
        ...(current ? { currentPackageId: current.id } : {}),
        ...(latest ? { latest } : {}),
      }),
    );
  }
}
