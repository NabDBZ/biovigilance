/**
 * Certificats AS2 (lot M6-05) : `GET /certificates`, `POST /certificates` (certificat public PEM ;
 * la clé privée reste dans le coffre).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { m6CertificateViewSchema } from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import { certificateView, type CertificateService } from './certificate.service.js';

/** Certificats. */
@Controller('api/v1/m6')
export class CertificatesController {
  constructor(@Inject(M6_TOKENS.certificates) private readonly certificates: CertificateService) {}

  @Get('certificates')
  @RequirePermission('m6.channel.read')
  async list(@Req() req: unknown) {
    const rows = await this.certificates.list(toServiceContext(req));
    return rows.map((c) => m6CertificateViewSchema.parse(certificateView(c)));
  }

  @Post('certificates')
  @HttpCode(201)
  @RequirePermission('m6.certificate.manage')
  async register(@Body() body: unknown, @Req() req: unknown) {
    const row = await this.certificates.register(toServiceContext(req), body);
    return m6CertificateViewSchema.parse(certificateView(row));
  }
}
