/**
 * `GET /api/v1/m6/acks/{id}/content` (décision 2026-11-29b) : contenu d'un accusé (déchiffré s'il
 * est arrivé par AS2), pour le compte de service du module source (ex. M1 relit ACK.B : numéro
 * AER, codes CA/CR) ou un utilisateur habilité. Téléchargement audité.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m6IdParamsSchema } from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { AckService } from './ack.service.js';

interface BinaryReply {
  status(code: number): BinaryReply;
  headers(h: Record<string, string>): BinaryReply;
  send(body: Uint8Array): unknown;
}

/** Contenu des accusés. */
@Controller('api/v1/m6')
export class AckContentController {
  constructor(@Inject(M6_TOKENS.acks) private readonly acks: AckService) {}

  @Get('acks/:id/content')
  @RequirePermission('m6.submission.read')
  async content(@Param() params: unknown, @Req() req: unknown, @Res() reply: BinaryReply) {
    const { id } = m6IdParamsSchema.parse(params);
    const out = await this.acks.content(toServiceContext(req), id as UUID);
    return reply
      .status(200)
      .headers({ 'content-type': out.mime, 'x-content-sha256': out.sha256 })
      .send(out.bytes);
  }
}
