/**
 * `/api/v1/m4/recalls` et `/api/v1/m4/mock-recalls` (M4 §7 ; lots M4-07 à M4-09) : lecture,
 * rapports à Santé Canada (soumission M6), communications, destinataires, lancement, efficacité,
 * réconciliation, fin et clôture. Les actions signées exposent un défi (`…/challenge`).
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
import type { EsignProof, JsonValue, UUID } from '@biovigil/contracts';
import {
  m4ConsigneeListSchema,
  m4ConsigneeParamsSchema,
  m4IdParamsSchema,
  m4RecallHcReportCreatedSchema,
  m4RecallReconciliationSchema,
  m4RecallSchema,
} from '@biovigil/contracts/m4';
import { Public, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { m4Fail } from '../../common/platform.js';
import { M4_TOKENS } from '../../common/tokens.js';
import type { M4Services } from '../../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Rappels. */
@Controller('api/v1/m4/recalls')
export class RecallsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Get()
  @RequirePermission('m4.recall.read')
  async list(@Query() q: { status?: string }, @Req() req: unknown) {
    const rows = await this.s.recalls.list(toServiceContext(req), q.status ? q : {});
    return { items: rows.map((r) => m4RecallSchema.parse(r)) };
  }

  @Get(':id')
  @RequirePermission('m4.recall.read')
  async get(@Param() p: unknown, @Req() req: unknown) {
    return m4RecallSchema.parse(await this.s.recalls.get(toServiceContext(req), idOf(p)));
  }

  @Get(':id/frm0356')
  @RequirePermission('m4.recall.read')
  frm0356(@Param() p: unknown, @Query() q: { lang?: string }, @Req() req: unknown) {
    return this.s.documents.frm0356(toServiceContext(req), idOf(p), q.lang === 'en' ? 'en' : 'fr');
  }

  @Post(':id/hc-reports')
  @HttpCode(201)
  @RequirePermission('m4.recall.communicate')
  async hcReport(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const out = await this.s.recalls.createHcReport(toServiceContext(req), idOf(p), body);
    return m4RecallHcReportCreatedSchema.parse({
      report: {
        id: out.report.id,
        recallId: out.report.recallId,
        type: out.report.type,
        deadlineId: out.report.deadlineId,
        documentVersionId: out.report.documentVersionId,
        submissionId: out.report.submissionId,
        sentAt: out.report.sentAt,
        hcRequestReceivedAt: out.report.hcRequestReceivedAt,
      },
      submissionId: out.submissionId,
    });
  }

  @Post(':id/communications')
  @HttpCode(201)
  @RequirePermission('m4.recall.communicate')
  communication(
    @Param() p: unknown,
    @Body() body: { audience: string; language: 'fr' | 'en'; documentVersionId: UUID },
    @Req() req: unknown,
  ) {
    return this.s.recalls.addCommunication(toServiceContext(req), idOf(p), body);
  }

  @Post(':id/phone-notice')
  @HttpCode(200)
  @RequirePermission('m4.recall.communicate')
  async phone(@Param() p: unknown, @Body() body: { at: string }, @Req() req: unknown) {
    return m4RecallSchema.parse(
      await this.s.recalls.recordPhoneNotice(toServiceContext(req), idOf(p), body.at),
    );
  }

  @Get(':id/consignees')
  @RequirePermission('m4.recall.read')
  async consignees(@Param() p: unknown, @Req() req: unknown) {
    return m4ConsigneeListSchema.parse(
      await this.s.consignees.list(toServiceContext(req), idOf(p)),
    );
  }

  @Post(':id/consignees/generate')
  @HttpCode(200)
  @RequirePermission('m4.recall_consignee.manage')
  async generate(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4ConsigneeListSchema.parse(
      await this.s.consignees.generate(toServiceContext(req), idOf(p), body),
    );
  }

  @Post(':id/consignees/freeze/challenge')
  @HttpCode(200)
  @RequirePermission('m4.recall.manage')
  freezeChallenge(@Param() p: unknown, @Req() req: unknown) {
    return this.s.consignees.freezeChallenge(toServiceContext(req), idOf(p));
  }

  @Post(':id/consignees/freeze')
  @HttpCode(200)
  @RequirePermission('m4.recall.manage')
  async freeze(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4ConsigneeListSchema.parse(
      await this.s.consignees.freeze(toServiceContext(req), idOf(p), body),
    );
  }

  @Patch(':id/consignees/:cid')
  @RequirePermission('m4.recall_consignee.manage')
  async patchConsignee(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, cid } = m4ConsigneeParamsSchema.parse(p);
    const row = await this.s.consignees.patch(toServiceContext(req), id as UUID, cid as UUID, body);
    return { id: row.id, notifiedAt: row.notifiedAt, ackReceivedAt: row.ackReceivedAt };
  }

  @Post(':id/:action/challenge')
  @HttpCode(200)
  @RequirePermission('m4.recall.manage')
  challenge(
    @Param() p: { id: string; action: string },
    @Body() body: Record<string, JsonValue>,
    @Req() req: unknown,
  ) {
    const action = p.action as 'launch' | 'end' | 'close';
    if (!['launch', 'end', 'close'].includes(action)) {
      m4Fail('M4_INVALID_TRANSITION', { action: p.action });
    }
    return this.s.recalls.actionChallenge(toServiceContext(req), idOf(p), action, body ?? {});
  }

  @Post(':id/launch')
  @HttpCode(200)
  @RequirePermission('m4.recall.manage')
  async launch(@Param() p: unknown, @Body() body: { esign: EsignProof }, @Req() req: unknown) {
    return m4RecallSchema.parse(await this.s.recalls.launch(toServiceContext(req), idOf(p), body));
  }

  @Post(':id/effectiveness-checks')
  @HttpCode(201)
  @RequirePermission('m4.recall.manage')
  check(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.closeout.addCheck(toServiceContext(req), idOf(p), body);
  }

  @Get(':id/reconciliation')
  @RequirePermission('m4.recall.read')
  async reconciliation(@Param() p: unknown, @Req() req: unknown) {
    return m4RecallReconciliationSchema.parse(
      await this.s.closeout.reconciliation(toServiceContext(req), idOf(p)),
    );
  }

  @Post(':id/final-report')
  @HttpCode(201)
  @RequirePermission('m4.recall.communicate')
  async finalReport(
    @Param() p: unknown,
    @Body() body: { documentVersionId: UUID },
    @Req() req: unknown,
  ) {
    const out = await this.s.closeout.finalReport(
      toServiceContext(req),
      idOf(p),
      body.documentVersionId,
    );
    return { reportId: out.report.id, submissionId: out.submissionId };
  }

  @Post(':id/end')
  @HttpCode(200)
  @RequirePermission('m4.recall.manage')
  async end(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RecallSchema.parse(await this.s.recalls.end(toServiceContext(req), idOf(p), body));
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequirePermission('m4.recall.manage')
  async close(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RecallSchema.parse(await this.s.recalls.close(toServiceContext(req), idOf(p), body));
  }
}

/** Rappels simulés et accusés par lien unique. */
@Controller('api/v1/m4')
export class RecallExtrasController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post('mock-recalls')
  @HttpCode(201)
  @RequirePermission('m4.recall.manage')
  mock(@Body() body: unknown, @Req() req: unknown) {
    return this.s.recalls.mockRecall(toServiceContext(req), body);
  }

  /** Accusé d'un destinataire par lien unique (jeton aléatoire ; aucune PII rendue). */
  @Post('recall-acks/:token')
  @HttpCode(204)
  @Public()
  async ack(
    @Param() p: { token: string },
    @Body() body: { response?: string; qtyReportedOnHand?: number },
  ) {
    if (!/^[A-Za-z0-9_-]{32}$/.test(p.token)) return;
    await this.s.consignees.acknowledge(p.token, body ?? {});
  }
}
