/**
 * Rapprochement (lot M6-21) : `GET /reconciliations`, défi et revue signée.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import {
  m6IdParamsSchema,
  m6ListReconciliationsQuerySchema,
  m6ReconciliationViewSchema,
} from '@biovigil/contracts/m6';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseM6Input } from '../common/platform.js';
import { M6_TOKENS } from '../common/tokens.js';
import type { ReconciliationRow } from '../store/model.js';
import type { ReconciliationService } from './reconciliation.service.js';

/** Vue contractuelle d'un rapport de rapprochement. */
export function reconciliationView(r: ReconciliationRow) {
  return m6ReconciliationViewSchema.parse({
    id: r.id,
    runAt: r.runAt.toISOString(),
    periodFrom: r.periodFrom.toISOString(),
    periodTo: r.periodTo.toISOString(),
    checkedCount: r.checkedCount,
    anomalies: r.anomalies,
    ...(r.reviewedById ? { reviewedById: r.reviewedById } : {}),
    ...(r.reviewedAt ? { reviewedAt: r.reviewedAt.toISOString() } : {}),
    ...(r.reviewSignatureId ? { reviewSignatureId: r.reviewSignatureId } : {}),
  });
}

/** Rapprochement. */
@Controller('api/v1/m6')
export class ReconciliationController {
  constructor(
    @Inject(M6_TOKENS.reconciliation) private readonly reconciliation: ReconciliationService,
  ) {}

  @Get('reconciliations')
  @RequirePermission('m6.reconciliation.review')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const q = parseM6Input(m6ListReconciliationsQuerySchema, query);
    const rows = await this.reconciliation.list(toServiceContext(req), {
      ...(q.reviewed ? { reviewed: q.reviewed === 'true' } : {}),
      ...(q.from ? { from: q.from } : {}),
      ...(q.to ? { to: q.to } : {}),
    });
    return { items: rows.slice(0, q.limit ?? 50).map(reconciliationView), total: rows.length };
  }

  @Post('reconciliations/:id/review-challenge')
  @HttpCode(200)
  @RequirePermission('m6.reconciliation.review')
  reviewChallenge(@Param() params: unknown, @Req() req: unknown) {
    const { id } = parseM6Input(m6IdParamsSchema, params);
    return this.reconciliation.reviewChallenge(toServiceContext(req), id as UUID);
  }

  @Post('reconciliations/:id/review')
  @HttpCode(200)
  @RequirePermission('m6.reconciliation.review')
  async review(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = parseM6Input(m6IdParamsSchema, params);
    return reconciliationView(
      await this.reconciliation.review(toServiceContext(req), id as UUID, body),
    );
  }
}
