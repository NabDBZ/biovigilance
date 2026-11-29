/**
 * Endpoints des textes intégraux et des licences (lot M3-11) : `POST /articles/:id/copies`,
 * `GET /copies/:id/view` (PDF filigrané), `POST /copies/:id/share-with-hc`,
 * `GET/POST /licences`.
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
import { pageSchema } from '@biovigil/contracts';
import { m3ArticleCopySchema, m3IdParamsSchema, m3LicenceSchema } from '@biovigil/contracts/m3';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM3Input } from '../common/platform.js';
import { M3_TOKENS } from '../common/tokens.js';
import type { CopyRow, LicenceRow } from '../store/model.js';
import { retentionConflict, type CopyService } from './copy.service.js';

/** Vue `ArticleCopy`. */
export const copyView = (c: CopyRow) => m3ArticleCopySchema.parse(c);
/** Vue `CopyrightLicence`. */
export const licenceView = (l: LicenceRow) =>
  m3LicenceSchema.parse({ ...l, retentionConflict: retentionConflict(l) });

interface PdfReply {
  header(name: string, value: string): unknown;
}

const id = (params: unknown) => parseM3Input(m3IdParamsSchema, params).id as UUID;

/** Textes intégraux et licences. */
@Controller('api/v1/m3')
export class CopiesController {
  constructor(@Inject(M3_TOKENS.copies) private readonly copies: CopyService) {}

  @Post('articles/:id/copies')
  @RequirePermission('m3.copy.upload')
  async create(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return copyView(await this.copies.create(toServiceContext(req), id(params), body));
  }

  @Get('copies/:id/view')
  @RequirePermission('m3.copy.view')
  async view(
    @Param() params: unknown,
    @Query('download') download: string | undefined,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: PdfReply,
  ) {
    const out = await this.copies.view(toServiceContext(req), id(params), {
      download: download === 'true',
    });
    reply.header('content-type', 'application/pdf');
    reply.header('cache-control', 'no-store');
    reply.header(
      'content-disposition',
      download === 'true' ? 'attachment; filename="copie-filigranee.pdf"' : 'inline',
    );
    return Buffer.from(out.bytes);
  }

  @Post('copies/:id/share-with-hc')
  @HttpCode(200)
  @RequirePermission('m3.copy.share_hc')
  async share(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return copyView(await this.copies.shareWithHc(toServiceContext(req), id(params), body));
  }

  @Get('licences')
  @RequirePermission('m3.licence.read')
  async licences(@Req() req: unknown) {
    const items = await this.copies.licences(toServiceContext(req));
    return pageSchema(m3LicenceSchema).parse({
      items: items.map(licenceView),
      total: items.length,
    });
  }

  @Post('licences')
  @RequirePermission('m3.licence.manage')
  async createLicence(@Body() body: unknown, @Req() req: unknown) {
    return licenceView(await this.copies.createLicence(toServiceContext(req), body));
  }
}
