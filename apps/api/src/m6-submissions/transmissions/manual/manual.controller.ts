/**
 * Endpoints du mode paquet (lot M6-15) : assemblage, défi et signature `submitted` du manifeste,
 * téléchargement audité, consignation d'un envoi manuel, import et rapprochement des accusés.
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
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m6IdParamsSchema,
  m6ImportAcknowledgementBodySchema,
  m6ImportAcknowledgementResponseSchema,
  m6MatchAcknowledgementResponseSchema,
  m6PackageSummarySchema,
  m6TransmissionDetailSchema,
} from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { AckService } from '../../acknowledgements/ack.service.js';
import { m6Fail } from '../../common/platform.js';
import { M6_TOKENS } from '../../common/tokens.js';
import type { M6Store } from '../../store/store.js';
import {
  acknowledgementView,
  packageSummary,
  proofView,
  transmissionView,
} from '../../submissions/views.js';
import type { ManualTransmissionService } from './manual.service.js';
import type { PackageService } from './package.service.js';

interface BinaryReply {
  status(code: number): BinaryReply;
  headers(h: Record<string, string>): BinaryReply;
  send(body: Uint8Array): unknown;
}

/** Mode paquet à télécharger. */
@Controller('api/v1/m6')
export class ManualPackageController {
  constructor(
    @Inject(M6_TOKENS.packages) private readonly packages: PackageService,
    @Inject(M6_TOKENS.manual) private readonly manual: ManualTransmissionService,
    @Inject(M6_TOKENS.acks) private readonly acks: AckService,
    @Inject(M6_TOKENS.store) private readonly store: M6Store,
  ) {}

  @Post('packages/:id/assemble')
  @HttpCode(200)
  @RequirePermission('m6.package.prepare')
  async assemble(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const pkg = await this.packages.assemble(toServiceContext(req), id as UUID, body);
    return m6PackageSummarySchema.parse(packageSummary(pkg));
  }

  @Post('packages/:id/ectd-sequence')
  @HttpCode(200)
  @RequirePermission('m6.package.prepare')
  async importEctd(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const pkg = await this.packages.importEctdSequence(toServiceContext(req), id as UUID, body);
    return m6PackageSummarySchema.parse(packageSummary(pkg));
  }

  @Post('packages/:id/sign-challenge')
  @HttpCode(200)
  @RequirePermission('m6.package.sign')
  signChallenge(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    return this.packages.signChallenge(toServiceContext(req), id as UUID);
  }

  @Post('packages/:id/sign')
  @HttpCode(200)
  @RequirePermission('m6.package.sign')
  async sign(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const pkg = await this.packages.sign(toServiceContext(req), id as UUID, body);
    return m6PackageSummarySchema.parse(packageSummary(pkg));
  }

  @Get('packages/:id/download')
  @RequirePermission('m6.package.download')
  async download(
    @Param() params: unknown,
    @Query() query: unknown,
    @Req() req: unknown,
    @Res() reply: BinaryReply,
  ) {
    const { id } = m6IdParamsSchema.parse(params);
    const out = await this.packages.download(toServiceContext(req), id as UUID, query);
    return reply
      .status(200)
      .headers({
        'content-type': out.mime,
        'content-disposition': `attachment; filename="${out.fileName}"`,
        'x-content-sha256': out.sha256,
      })
      .send(out.bytes);
  }

  @Post('transmissions/:id/manual-record')
  @HttpCode(200)
  @RequirePermission('m6.transmission.send')
  async record(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const out = await this.manual.record(toServiceContext(req), id as UUID, body);
    const submission = await this.store.getSubmission(out.transmission.submissionId);
    return m6TransmissionDetailSchema.parse({
      transmission: transmissionView(out.transmission),
      acknowledgements: (await this.store.listAcknowledgements(out.transmission.id)).map(
        acknowledgementView,
      ),
      proofs: (await this.store.listProofs(out.transmission.id)).map(proofView),
      ...(submission?.deadlineId ? { upstreamDeadlineId: submission.deadlineId } : {}),
    });
  }

  @Post('acknowledgements/import')
  @HttpCode(201)
  @RequirePermission('m6.acknowledgement.manage')
  async importAck(@Body() body: unknown, @Req() req: unknown) {
    const input = m6ImportAcknowledgementBodySchema.parse(body);
    const out = await this.acks.importFile(
      toServiceContext(req),
      { fileId: input.file.fileId as UUID, sha256: input.file.sha256 },
      input.typeHint,
    );
    return m6ImportAcknowledgementResponseSchema.parse({
      acknowledgement: acknowledgementView(out.ack),
      proposedTransmissionIds: out.proposedTransmissionIds,
    });
  }

  @Post('acknowledgements/:id/match')
  @HttpCode(200)
  @RequirePermission('m6.acknowledgement.manage')
  async match(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const out = await this.acks.match(toServiceContext(req), id as UUID, body);
    const transmission =
      out.transmission ?? (await this.store.getTransmission(out.ack.transmissionId as UUID));
    if (!transmission) m6Fail('TRANSMISSION_NOT_FOUND', { ackId: id });
    return m6MatchAcknowledgementResponseSchema.parse({
      acknowledgement: acknowledgementView(out.ack),
      transmission: transmissionView(transmission),
    });
  }
}
