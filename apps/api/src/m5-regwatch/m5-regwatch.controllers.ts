/**
 * Contrôleurs REST de M5 (`/api/v1/m5/...`, catalogue `M5_ROUTES`) pour les lots du jalon D6 :
 * tableau de bord, autorisations, référentiel, plans de référence et jalons, VAN, indicateurs et
 * rapport mensuel. La garde de la coquille contrôle la permission de la route ; les services
 * revérifient la permission et l'ABAC (ex. `qp_rsd` : permis seulement, financiers).
 *
 * Deux routes ne figurent pas encore au catalogue (demande de contrat
 * `2026-11-29-m5-api-d6.md`) : `POST /baselines/{id}/freeze/challenge` et
 * `POST /reports/monthly/{id}/challenge` (défi de signature calculé côté serveur), ainsi que
 * `GET /reports/monthly` et `GET /reports/monthly/{id}/pdf`.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import {
  m5AuthorizationListQuerySchema,
  m5BaselineListQuerySchema,
  m5CriticalPathQuerySchema,
  m5DashboardQuerySchema,
  m5IdParamsSchema,
  m5KpiQuerySchema,
  m5ReferenceKindParamsSchema,
  m5ReferenceVersionParamsSchema,
} from '@biovigil/contracts/m5';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from './common/platform.js';
import type { M5Services } from './services.js';
import { M5_VEILLE_CONTROLLERS } from './m5-regwatch.veille.controllers.js';
import { productRegistration } from './authorizations/product-registration.js';

/** Jeton des services de M5. */
export const M5_SERVICES = 'biovigil:m5:Services';

const id = (params: unknown) => parseInput(m5IdParamsSchema, params).id;

interface Reply {
  status(code: number): Reply;
  header(name: string, value: string): Reply;
}

/** Tableau de bord, indicateurs. */
@Controller('api/v1/m5')
export class M5DashboardController {
  constructor(@Inject(M5_SERVICES) private readonly s: M5Services) {}

  @Get('dashboard')
  @RequirePermission('m5.dashboard.read')
  dashboard(@Query() q: unknown, @Req() req: unknown) {
    return this.s.kpis.dashboard(toServiceContext(req), parseInput(m5DashboardQuerySchema, q));
  }

  @Get('kpis')
  @RequirePermission('m5.dashboard.read')
  kpis(@Query() q: unknown, @Req() req: unknown) {
    return this.s.kpis.series(toServiceContext(req), parseInput(m5KpiQuerySchema, q));
  }
}

/** Fiche d'enregistrement d'un produit (E2). */
@Controller('api/v1/m5/products')
export class M5ProductsController {
  constructor(@Inject(M5_SERVICES) private readonly s: M5Services) {}

  @Get(':id/registration')
  @RequirePermission('m5.authorization.read')
  registration(@Param() p: unknown, @Req() req: unknown) {
    return productRegistration(
      this.s.platform,
      this.s.store,
      this.s.authorizations,
      toServiceContext(req),
      id(p),
    );
  }
}

/** Autorisations. */
@Controller('api/v1/m5/authorizations')
export class M5AuthorizationsController {
  constructor(@Inject(M5_SERVICES) private readonly s: M5Services) {}

  @Get()
  @RequirePermission('m5.authorization.read')
  async list(@Query() q: unknown, @Req() req: unknown) {
    const f = parseInput(m5AuthorizationListQuerySchema, q);
    const items = await this.s.authorizations.list(toServiceContext(req), f);
    return { items, total: items.length };
  }

  @Post()
  @RequirePermission('m5.authorization.write')
  async create(
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    reply.status(201);
    return this.s.authorizations.create(toServiceContext(req), body);
  }

  @Post('from-template')
  @RequirePermission('m5.authorization.write')
  async fromTemplate(
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    reply.status(201);
    return this.s.authorizations.fromTemplate(toServiceContext(req), body);
  }

  @Get(':id')
  @RequirePermission('m5.authorization.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.authorizations.get(toServiceContext(req), id(p));
  }

  @Patch(':id')
  @RequirePermission('m5.authorization.write')
  patch(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.authorizations.patch(toServiceContext(req), id(p), body);
  }

  @Post(':id/transitions')
  @RequirePermission('m5.authorization.transition')
  transition(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.authorizations.transition(toServiceContext(req), id(p), body);
  }

  @Post(':id/clock-events')
  @RequirePermission('m5.authorization.write')
  clock(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.authorizations.clockEvent(toServiceContext(req), id(p), body);
  }
}

/** Référentiel des frais et des normes. */
@Controller('api/v1/m5/reference')
export class M5ReferenceController {
  constructor(@Inject(M5_SERVICES) private readonly s: M5Services) {}

  @Get(':kind')
  @RequirePermission('m5.dashboard.read')
  list(@Param() p: unknown, @Req() req: unknown) {
    const { kind } = parseInput(m5ReferenceKindParamsSchema, p);
    return this.s.reference.list(toServiceContext(req), kind);
  }

  @Post(':kind')
  @RequirePermission('m5.reference.propose')
  propose(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { kind } = parseInput(m5ReferenceKindParamsSchema, p);
    return this.s.reference.propose(toServiceContext(req), kind, body);
  }

  @Post(':kind/:id/verify')
  @RequirePermission('m5.reference.verify')
  verify(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const v = parseInput(m5ReferenceVersionParamsSchema, p);
    return this.s.reference.verify(toServiceContext(req), v.kind, v.id, body);
  }
}

/** Plans de référence, jalons. */
@Controller('api/v1/m5')
export class M5TimelineController {
  constructor(@Inject(M5_SERVICES) private readonly s: M5Services) {}

  @Get('baselines')
  @RequirePermission('m5.dashboard.read')
  baselines(@Query() q: unknown, @Req() req: unknown) {
    const { scenario } = parseInput(m5BaselineListQuerySchema, q);
    return this.s.milestones.listBaselines(toServiceContext(req), scenario);
  }

  @Get('baselines/:id/milestones')
  @RequirePermission('m5.dashboard.read')
  milestones(@Param() p: unknown, @Req() req: unknown) {
    return this.s.milestones.listMilestones(toServiceContext(req), id(p));
  }

  @Post('baselines/:id/freeze/challenge')
  @RequirePermission('m5.baseline.freeze')
  freezeChallenge(@Param() p: unknown, @Req() req: unknown) {
    return this.s.milestones.freezeChallenge(toServiceContext(req), id(p));
  }

  @Post('baselines/:id/freeze')
  @RequirePermission('m5.baseline.freeze')
  freeze(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.milestones.freeze(toServiceContext(req), id(p), body);
  }

  @Post('baselines/:id/rebaseline')
  @RequirePermission('m5.baseline.freeze')
  rebaseline(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.milestones.rebaseline(toServiceContext(req), id(p), body);
  }

  @Get('milestones/critical-path')
  @RequirePermission('m5.dashboard.read')
  criticalPath(@Query() q: unknown, @Req() req: unknown) {
    const v = parseInput(m5CriticalPathQuerySchema, q);
    return this.s.milestones.criticalPath(toServiceContext(req), v.scenario, v.wave);
  }

  @Patch('milestones/:id')
  @RequirePermission('m5.milestone.write')
  patch(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.milestones.patch(toServiceContext(req), id(p), body);
  }
}

/** VAN et rapport mensuel. */
@Controller('api/v1/m5')
export class M5ReportingController {
  constructor(@Inject(M5_SERVICES) private readonly s: M5Services) {}

  @Post('npv/recalculate')
  @RequirePermission('m5.npv.recalculate')
  recalc(@Body() body: unknown, @Req() req: unknown) {
    return this.s.npv.recalculate(toServiceContext(req), body, 'manual');
  }

  @Get('npv/runs')
  @RequirePermission('m5.npv.read')
  async runs(@Req() req: unknown) {
    const items = await this.s.npv.listRuns(toServiceContext(req));
    return { items, total: items.length };
  }

  @Get('npv/runs/:id')
  @RequirePermission('m5.npv.read')
  run(@Param() p: unknown, @Req() req: unknown) {
    return this.s.npv.getRun(toServiceContext(req), id(p));
  }

  @Get('reports/monthly')
  @RequirePermission('m5.report.read')
  async reports(@Req() req: unknown) {
    const items = await this.s.reports.list(toServiceContext(req));
    return { items, total: items.length };
  }

  @Post('reports/monthly')
  @RequirePermission('m5.report.author')
  async generate(
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    reply.status(201);
    return this.s.reports.generate(toServiceContext(req), body);
  }

  @Post('reports/monthly/:id/challenge')
  @RequirePermission('m5.report.read')
  challenge(@Param() p: unknown, @Req() req: unknown) {
    return this.s.reports.signChallenge(toServiceContext(req), id(p));
  }

  @Post('reports/monthly/:id/submit')
  @RequirePermission('m5.report.author')
  submit(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.reports.sign(toServiceContext(req), id(p), body);
  }

  @Post('reports/monthly/:id/sign')
  @RequirePermission('m5.report.approve')
  sign(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.reports.sign(toServiceContext(req), id(p), body);
  }

  @Post('reports/monthly/:id/distribute')
  @RequirePermission('m5.report.author')
  distribute(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.reports.distribute(toServiceContext(req), id(p), body);
  }

  @Get('reports/monthly/:id/pdf')
  @RequirePermission('m5.report.read')
  async pdf(@Param() p: unknown, @Req() req: unknown, @Res({ passthrough: true }) reply: Reply) {
    const out = await this.s.reports.exportPdf(toServiceContext(req), id(p));
    reply.header('content-type', 'application/pdf').header('x-content-sha256', out.sha256);
    return Buffer.from(out.bytes);
  }
}

/** Contrôleurs de M5. */
export const M5_CONTROLLERS = [
  M5DashboardController,
  M5ProductsController,
  M5AuthorizationsController,
  M5ReferenceController,
  M5TimelineController,
  M5ReportingController,
  ...M5_VEILLE_CONTROLLERS,
];
