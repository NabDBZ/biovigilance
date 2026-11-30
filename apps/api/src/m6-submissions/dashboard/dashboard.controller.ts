/**
 * Tableau de suivi et tableau de bord de M6 (lots M6-23 à M6-26) : `GET /board`,
 * `GET /dashboard`, `GET /submissions`.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { BoardService } from './board.service.js';

/** Tableau de suivi. */
@Controller('api/v1/m6')
export class DashboardController {
  constructor(@Inject(M6_TOKENS.board) private readonly board: BoardService) {}

  @Get('board')
  @RequirePermission('m6.dashboard.read')
  getBoard(@Query() query: unknown, @Req() req: unknown) {
    return this.board.board(toServiceContext(req), query);
  }
}
