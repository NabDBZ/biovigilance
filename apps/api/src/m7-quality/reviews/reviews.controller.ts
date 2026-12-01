/**
 * Endpoints des revues techniques (`/api/v1/m7/periodic-reviews`, `/audit-trail-reviews`,
 * `/access-reviews`, `/restore-tests`, §7).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M7_TOKENS } from '../common/tokens.js';
import type { ReviewsService } from './reviews.service.js';

/** Revues techniques. */
@Controller('api/v1/m7')
export class ReviewsController {
  constructor(@Inject(M7_TOKENS.reviews) private readonly svc: ReviewsService) {}

  @Get('periodic-reviews')
  @RequirePermission('m7.review.manage')
  listPeriodic(@Req() req: unknown) {
    return this.svc.list(toServiceContext(req), 'periodic_review');
  }

  @Post('periodic-reviews')
  @HttpCode(201)
  @RequirePermission('m7.review.manage')
  periodic(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.record(toServiceContext(req), 'periodic_review', body);
  }

  @Get('audit-trail-reviews')
  @RequirePermission('m7.review.manage')
  listAuditTrail(@Req() req: unknown) {
    return this.svc.list(toServiceContext(req), 'audit_trail_review');
  }

  @Post('audit-trail-reviews')
  @HttpCode(201)
  @RequirePermission('m7.review.manage')
  auditTrail(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.record(toServiceContext(req), 'audit_trail_review', body);
  }

  @Get('access-reviews')
  @RequirePermission('m7.review.manage')
  listAccess(@Req() req: unknown) {
    return this.svc.list(toServiceContext(req), 'access_review');
  }

  @Post('access-reviews')
  @HttpCode(201)
  @RequirePermission('m7.review.manage')
  access(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.record(toServiceContext(req), 'access_review', body);
  }

  @Get('restore-tests')
  @RequirePermission('m7.review.manage')
  listRestore(@Req() req: unknown) {
    return this.svc.list(toServiceContext(req), 'restore_test');
  }

  @Post('restore-tests')
  @HttpCode(201)
  @RequirePermission('m7.review.manage')
  restore(@Body() body: unknown, @Req() req: unknown) {
    return this.svc.record(toServiceContext(req), 'restore_test', body);
  }
}
