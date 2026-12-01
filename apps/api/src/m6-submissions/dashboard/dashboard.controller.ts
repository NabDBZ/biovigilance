/**
 * Tableau de suivi et tableau de bord de M6 (lots M6-23 à M6-26) : `GET /board`,
 * `GET /dashboard`.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { BoardService } from './board.service.js';
import type { DashboardService } from './dashboard.service.js';

/** Tableau de suivi. */
@Controller('api/v1/m6')
export class DashboardController {
  constructor(
    @Inject(M6_TOKENS.board) private readonly board: BoardService,
    @Inject(M6_TOKENS.dashboard) private readonly dashboard: DashboardService,
  ) {}

  @Get('dashboard')
  @RequirePermission('m6.dashboard.read')
  getDashboard(@Query() query: unknown, @Req() req: unknown) {
    return this.dashboard.dashboard(toServiceContext(req), query);
  }

  @Get('board')
  @RequirePermission('m6.dashboard.read')
  getBoard(@Query() query: unknown, @Req() req: unknown) {
    return this.board.board(toServiceContext(req), query);
  }
}
