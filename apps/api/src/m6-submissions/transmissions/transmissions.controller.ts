/**
 * Transmissions (§7) : mise en file d'un paquet signé, détail (chronologie des accusés et des
 * preuves), annulation motivée. Le bac à sable n'est pas exposé par l'API : `POST
 * /packages/{id}/transmit` ne lance jamais une transmission directe tant que la barrière tient.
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
  m6ReasonBodySchema,
  m6TransmissionDetailSchema,
  m6TransmissionViewSchema,
  m6TransmitPackageResponseSchema,
} from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { m6Fail } from '../common/platform.js';
import { M6_TOKENS } from '../common/tokens.js';
import type { M6Store } from '../store/store.js';
import { acknowledgementView, proofView, transmissionView } from '../submissions/views.js';
import type { JournalService } from '../journal/journal.service.js';
import type { TransmissionService } from './transmission.service.js';

interface BinaryReply {
  status(code: number): BinaryReply;
  headers(h: Record<string, string>): BinaryReply;
  send(body: Uint8Array): unknown;
}

/** Transmissions. */
@Controller('api/v1/m6')
export class TransmissionsController {
  constructor(
    @Inject(M6_TOKENS.transmissions) private readonly transmissions: TransmissionService,
    @Inject(M6_TOKENS.store) private readonly store: M6Store,
    @Inject(M6_TOKENS.journal) private readonly journal: JournalService,
  ) {}

  @Get('transmissions')
  @RequirePermission('m6.transmission.read')
  list(@Query() query: unknown, @Req() req: unknown) {
    return this.journal.list(toServiceContext(req), query);
  }

  // Déclaré avant `transmissions/:id` : `export` ne doit pas être pris pour un identifiant.
  @Get('transmissions/export')
  @RequirePermission('m6.journal.export')
  async exportJournal(@Query() query: unknown, @Req() req: unknown, @Res() reply: BinaryReply) {
    const out = await this.journal.export(toServiceContext(req), query);
    return reply
      .status(200)
      .headers({
        'content-type': out.mime,
        'content-disposition': `attachment; filename="${out.fileName}"`,
        'x-content-sha256': out.sha256,
      })
      .send(out.bytes);
  }

  @Post('packages/:id/transmit')
  @HttpCode(201)
  @RequirePermission('m6.transmission.send')
  async transmit(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const out = await this.transmissions.queue(toServiceContext(req), id as UUID, body);
    return m6TransmitPackageResponseSchema.parse({
      transmission: transmissionView(out.transmission),
      directModeGate: out.directModeGate,
    });
  }

  @Get('transmissions/:id')
  @RequirePermission('m6.transmission.read')
  async get(@Param() params: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const t = await this.store.getTransmission(id as UUID);
    if (!t) m6Fail('TRANSMISSION_NOT_FOUND', { transmissionId: id });
    const submission = await this.store.getSubmission(t.submissionId);
    return m6TransmissionDetailSchema.parse({
      transmission: transmissionView(t),
      acknowledgements: (await this.store.listAcknowledgements(t.id)).map(acknowledgementView),
      proofs: (await this.store.listProofs(t.id)).map(proofView),
      ...(submission?.deadlineId ? { upstreamDeadlineId: submission.deadlineId } : {}),
    });
  }

  @Post('transmissions/:id/cancel')
  @HttpCode(200)
  @RequirePermission('m6.transmission.cancel')
  async cancel(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m6IdParamsSchema.parse(params);
    const { reason } = m6ReasonBodySchema.parse(body);
    const row = await this.transmissions.cancel(toServiceContext(req), id as UUID, reason);
    return m6TransmissionViewSchema.parse(transmissionView(row));
  }
}
