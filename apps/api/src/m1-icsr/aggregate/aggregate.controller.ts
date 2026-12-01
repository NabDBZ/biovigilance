/**
 * Endpoints de lecture agrégée de M1 (lot M1-32) : `GET /aggregate/cases` (DC-M2-03, M2 et M8),
 * `GET /metrics/annual-summary` (§9.11) et `GET /cases/search` (DC-M3-02). Réponses validées par
 * les contrats ; aucune PII.
 *
 * @packageDocumentation
 */
import type { Provider } from '@nestjs/common';
import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import {
  aggregateCasesResponseSchema,
  annualSummarySchema,
  literatureCaseSearchResultSchema,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { M1Platform } from '../common/platform.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { IcsrRepository } from '../store/repository.js';
import { AggregateService, type ProductSubstanceResolver } from './aggregate.service.js';

/** Jeton du service agrégé. */
export const M1_AGGREGATE_TOKEN = 'biovigil:m1:AggregateService';

/** Fournisseurs du service agrégé (résolveur de substances facultatif). */
export function aggregateProviders(substancesOf?: ProductSubstanceResolver): Provider[] {
  return [
    {
      provide: M1_AGGREGATE_TOKEN,
      inject: [M1_TOKENS.platform, M1_TOKENS.repository],
      useFactory: (p: M1Platform, repo: IcsrRepository) =>
        new AggregateService(p, repo, substancesOf),
    },
  ];
}

/** Lecture agrégée (déclaré avant `CasesController` : `cases/search` avant `cases/:id`). */
@Controller('api/v1/m1')
export class AggregateController {
  constructor(@Inject(M1_AGGREGATE_TOKEN) private readonly service: AggregateService) {}

  @Get('aggregate/cases')
  @RequirePermission('m1.aggregate.read')
  async cases(@Query() query: unknown, @Req() req: unknown) {
    return aggregateCasesResponseSchema.parse(
      await this.service.cases(toServiceContext(req), query ?? {}),
    );
  }

  @Get('metrics/annual-summary')
  @RequirePermission('m1.metrics.read')
  async annual(@Query() query: unknown, @Req() req: unknown) {
    return annualSummarySchema.parse(
      await this.service.annualSummary(toServiceContext(req), query ?? {}),
    );
  }

  @Get('cases/search')
  @RequirePermission('m1.literature_case.search')
  async search(@Query() query: unknown, @Req() req: unknown) {
    return literatureCaseSearchResultSchema.parse(
      await this.service.searchLiterature(toServiceContext(req), query ?? {}),
    );
  }
}
