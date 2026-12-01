/**
 * `/api/v1/m4/rsd/incidents` et `/api/v1/m4/rsd/loss-thresholds` (M4 §7 ; lot M4-14).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { EsignProof, UUID } from '@biovigil/contracts';
import { m4IdParamsSchema, m4RsdIncidentSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M4_TOKENS } from '../../common/tokens.js';
import type { M4Services } from '../../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Incidents RSD. */
@Controller('api/v1/m4/rsd')
export class RsdIncidentsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post('incidents')
  @HttpCode(201)
  @RequirePermission('m4.rsd_incident.create')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(await this.s.rsd.create(toServiceContext(req), body));
  }

  @Get('incidents')
  @RequirePermission('m4.rsd_incident.read')
  async list(@Query() q: { status?: string }, @Req() req: unknown) {
    const rows = await this.s.rsd.list(toServiceContext(req), q.status ? q : {});
    return { items: rows.map((r) => m4RsdIncidentSchema.parse(r)) };
  }

  @Get('incidents/:id')
  @RequirePermission('m4.rsd_incident.read')
  async get(@Param() p: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(await this.s.rsd.get(toServiceContext(req), idOf(p)));
  }

  @Post('incidents/:id/qualify')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.report')
  async qualify(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(
      await this.s.rsd.qualify(toServiceContext(req), idOf(p), body),
    );
  }

  @Post('incidents/:id/police-report')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.report')
  async police(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(
      await this.s.rsd.policeReport(toServiceContext(req), idOf(p), body),
    );
  }

  @Post('incidents/:id/hc-report')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.report')
  async hc(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(
      await this.s.rsd.hcReport(toServiceContext(req), idOf(p), body),
    );
  }

  @Post('incidents/:id/:action/challenge')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.report')
  challenge(
    @Param() p: { id: string; action: string },
    @Body() body: { text: string },
    @Req() req: unknown,
  ) {
    const action = (['not_applicable', 'close', 'amend'] as const).find((a) => a === p.action);
    return this.s.rsd.challenge(toServiceContext(req), idOf(p), action ?? 'close', body.text);
  }

  @Post('incidents/:id/amend')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.report')
  async amend(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(await this.s.rsd.amend(toServiceContext(req), idOf(p), body));
  }

  @Post('incidents/:id/close')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.report')
  async close(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return m4RsdIncidentSchema.parse(await this.s.rsd.close(toServiceContext(req), idOf(p), body));
  }

  @Get('incidents/:id/report')
  @RequirePermission('m4.rsd_incident.read')
  report(@Param() p: unknown, @Query() q: { lang?: string }, @Req() req: unknown) {
    return this.s.documents.lossTheftReport(
      toServiceContext(req),
      idOf(p),
      q.lang === 'en' ? 'en' : 'fr',
    );
  }

  @Get('incidents/:id/deadlines-to-waive')
  @RequirePermission('m4.rsd_incident.read')
  waivable(@Param() p: unknown) {
    return this.s.rsd.deadlinesToWaive(idOf(p));
  }

  @Get('loss-thresholds')
  @RequirePermission('m4.rsd_incident.read')
  thresholds(@Req() req: unknown) {
    return this.s.rsd.listThresholds(toServiceContext(req));
  }

  /** Défi de signature d'un seuil (`authored` : qp_rsd ; `approved` : AQ). */
  @Post('loss-thresholds/:id/challenge')
  @HttpCode(200)
  @RequirePermission('m4.rsd_incident.read')
  thresholdChallenge(
    @Param() p: unknown,
    @Body() body: { meaning?: string } & Record<string, unknown>,
    @Req() req: unknown,
  ) {
    const { meaning, ...data } = body ?? {};
    const m = meaning === 'approved' ? 'approved' : 'authored';
    const id = idOf(p);
    return this.s.rsd.thresholdChallenge(
      toServiceContext(req),
      m === 'approved' ? { id, approve: true } : { id, ...data },
      m,
      id,
    );
  }

  @Post('loss-thresholds/:id')
  @HttpCode(201)
  @RequirePermission('m4.rsd_threshold.author')
  threshold(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.rsd.createThreshold(toServiceContext(req), idOf(p), body);
  }

  @Post('loss-thresholds/:id/approve')
  @HttpCode(200)
  @RequirePermission('m4.rsd_threshold.approve')
  approve(@Param() p: unknown, @Body() body: { esign: EsignProof }, @Req() req: unknown) {
    return this.s.rsd.approveThreshold(toServiceContext(req), idOf(p), body.esign);
  }
}
