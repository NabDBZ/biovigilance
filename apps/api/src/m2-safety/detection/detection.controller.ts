/**
 * Endpoints de la détection (`/api/v1/m2/detection-rules`, `/detection-runs`, lot M2-12).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m2DetectionRuleSchema,
  m2DetectionRunSchema,
  m2IdParamsSchema,
} from '@biovigil/contracts/m2';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from '../common/platform.js';
import { M2_TOKENS } from '../common/tokens.js';
import type { DetectionService } from './detection.service.js';

/** Détection des signaux. */
@Controller('api/v1/m2')
export class DetectionController {
  constructor(@Inject(M2_TOKENS.detection) private readonly svc: DetectionService) {}

  @Get('detection-rules')
  @RequirePermission('m2.detection_rule.manage')
  listRules(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.listRules(toServiceContext(req), query);
  }

  @Post('detection-rules')
  @RequirePermission('m2.detection_rule.manage')
  async createRule(@Body() body: unknown, @Req() req: unknown) {
    return m2DetectionRuleSchema.parse(await this.svc.createRule(toServiceContext(req), body));
  }

  @Get('detection-runs')
  @RequirePermission('m2.signal.read')
  listRuns(@Query() query: unknown, @Req() req: unknown) {
    return this.svc.listRuns(toServiceContext(req), query);
  }

  @Post('detection-runs')
  @RequirePermission('m2.detection_run.execute')
  async run(@Body() body: unknown, @Req() req: unknown) {
    return m2DetectionRunSchema.parse(await this.svc.run(toServiceContext(req), body));
  }

  @Post('detection-runs/:id/review')
  @HttpCode(200)
  @RequirePermission('m2.detection_run.review')
  async review(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseInput(m2IdParamsSchema, params);
    return m2DetectionRunSchema.parse(
      await this.svc.review(toServiceContext(req), id as UUID, body),
    );
  }
}
