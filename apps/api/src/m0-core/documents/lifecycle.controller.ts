/**
 * Endpoints du cycle de vie des versions (M0 §3.2, §7.2 ; lot M0-24) sous `/api/v1/m0`.
 * Les signatures elles-mêmes passent par `/esign/*` (M0-25), qui appelle
 * `DocumentLifecycle.onSignatureApplied` dans sa transaction.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import { m0Api, versionViewSchema, type UUID } from '@biovigil/contracts';
import type { DocumentLifecycle } from '@biovigil/documents/lifecycle';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { DOCUMENT_LIFECYCLE } from './tokens.js';

/** Cycle de vie des versions. */
@Controller('api/v1/m0/document-versions')
export class DocumentLifecycleController {
  constructor(@Inject(DOCUMENT_LIFECYCLE) private readonly lifecycle: DocumentLifecycle) {}

  @Post(':id/submit-for-review')
  @HttpCode(200)
  @RequirePermission('core.document.edit')
  async submitForReview(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const view = await this.lifecycle.submitForReview(toServiceContext(req), id as UUID);
    return versionViewSchema.parse(view);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermission('core.document.review')
  async reject(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    const view = await this.lifecycle.reject(toServiceContext(req), id as UUID, reason);
    return versionViewSchema.parse(view);
  }

  @Post(':id/retire')
  @HttpCode(200)
  @RequirePermission('core.document.retire')
  async retire(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.signedReasonBodySchema.parse(body);
    const view = await this.lifecycle.retire(
      toServiceContext(req),
      id as UUID,
      input.reason,
      input.signatureId as UUID,
    );
    return versionViewSchema.parse(view);
  }

  @Post(':id/mark-submitted')
  @HttpCode(200)
  @RequireAccess('service_account')
  async markSubmitted(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.markSubmittedBodySchema.parse(body);
    const view = await this.lifecycle.markSubmitted(
      toServiceContext(req),
      id as UUID,
      input.submissionId as UUID,
      input.signatureId as UUID,
    );
    return versionViewSchema.parse(view);
  }
}
