/**
 * Endpoints du catalogue restants du cycle d'un cas (lot M1-34) : exclusion d'une réception
 * (`out-of-scope`, REQ-M1-011), nouvelle version (suivi ou amendement, REQ-M1-014/015) et
 * téléchargement audité du XML d'un message.
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  caseIdParamsSchema,
  caseVersionCreateBodySchema,
  intakeOutOfScopeBodySchema,
  intakeViewSchema,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { audit, fail, m1Ref, write, type M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { IntakeService } from '../validity/intake.service.js';
import { M1_SUBMISSION_TOKENS } from '../submission/submission.providers.js';
import type { M1SubmissionDeps, IcsrSubmissionService } from '../submission/submission.service.js';
import type { CaseService } from './case.service.js';

const idParams = z.object({ id: z.string().uuid() });

/** Exclusion, versions et XML. */
@Controller('api/v1/m1')
export class LifecycleController {
  constructor(
    @Inject(M1_TOKENS.platform) private readonly p: M1Platform,
    @Inject(M1_TOKENS.intakes) private readonly intakes: IntakeService,
    @Inject(M1_TOKENS.cases) private readonly cases: CaseService,
    @Inject(M1_SUBMISSION_TOKENS.submission) private readonly submission: IcsrSubmissionService,
    @Inject(M1_SUBMISSION_TOKENS.deps) private readonly deps: M1SubmissionDeps,
  ) {}

  @Post('intakes/:id/out-of-scope')
  @HttpCode(200)
  @RequirePermission('m1.intake.exclude')
  async outOfScope(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const b = intakeOutOfScopeBodySchema.parse(body);
    const r = await this.intakes.exclude(
      toServiceContext(req),
      idParams.parse(params).id as UUID,
      b,
    );
    return partialNoDefaults(intakeViewSchema).parse({
      id: r.id,
      intakeNumber: r.intakeNumber,
      status: r.status,
      exclusionRationale: r.exclusionRationale,
    });
  }

  @Post('cases/:id/versions')
  @HttpCode(201)
  @RequirePermission('m1.case.edit')
  async newVersion(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const b = caseVersionCreateBodySchema.parse(body);
    const st = await this.cases.createVersion(
      toServiceContext(req),
      caseIdParamsSchema.parse(params).id,
      b,
    );
    return {
      caseId: st.case.id,
      versionNo: st.version.versionNo,
      kind: st.version.kind,
      status: st.version.status,
      ...(st.version.day0At ? { day0At: st.version.day0At } : {}),
    };
  }

  @Get('messages/:id/xml')
  @Header('content-type', 'application/xml; charset=utf-8')
  @RequirePermission('m1.message.read')
  async xml(@Param() params: unknown, @Req() req: unknown): Promise<string> {
    const ctx = toServiceContext(req);
    await this.p.authz.assert(ctx, 'm1.message.read');
    const m = await this.submission.requireMessage(idParams.parse(params).id as UUID);
    if (!m.xmlAttachmentId) fail('NOT_FOUND', 'message_xml_missing');
    const text = await this.deps.ackFiles.read(ctx, { fileId: m.xmlAttachmentId });
    await write(this.p, ctx, null, undefined, async (tctx) => {
      await audit(this.p, tctx, {
        action: 'export',
        entity: m1Ref('icsr_e2b_message', m.id),
        reason: 'xml_download',
        metadata: { caseId: m.caseId, sha256: m.xmlSha256 ?? null },
      });
    });
    return text;
  }
}
