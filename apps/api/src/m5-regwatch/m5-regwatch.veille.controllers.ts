/**
 * Contrôleurs REST de M5 hors jalon D6 (`/api/v1/m5/...`, catalogue `M5_ROUTES`) : concédants
 * (M5-06), sources et exécutions (M5-07). Les autres routes de la veille (liste de veille,
 * alertes, changements réglementaires, recherches, questions, imports) suivent dans ce fichier.
 * La garde de la coquille contrôle la permission de la route ; les services la revérifient.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import {
  m5DiligenceParamsSchema,
  m5IdParamsSchema,
  m5RegItemActionParamsSchema,
  m5SourceParamsSchema,
} from '@biovigil/contracts/m5';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { parseInput } from './common/platform.js';
import type { M5Services } from './services.js';
import { runView, sourceView } from './sources/source.service.js';
import { watchEntryView } from './watch/watch.service.js';

/** Jeton des services de M5 (même valeur que `M5_SERVICES`). */
const SERVICES = 'biovigil:m5:Services';

const id = (params: unknown) => parseInput(m5IdParamsSchema, params).id;
const code = (params: unknown) => parseInput(m5SourceParamsSchema, params).code;

interface Reply {
  status(code: number): Reply;
}

/** Pipeline des concédants (M5-06). */
@Controller('api/v1/m5/licensor-deals')
export class M5LicensorsController {
  constructor(@Inject(SERVICES) private readonly s: M5Services) {}

  @Get()
  @RequirePermission('m5.deal.read')
  async list(@Req() req: unknown) {
    const items = await this.s.licensors.list(toServiceContext(req));
    return { items, total: items.length };
  }

  @Get('compare')
  @RequirePermission('m5.deal.financials')
  compare(@Query() q: unknown, @Req() req: unknown) {
    return this.s.licensors.compare(toServiceContext(req), q);
  }

  @Get(':id')
  @RequirePermission('m5.deal.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.licensors.get(toServiceContext(req), id(p));
  }

  @Post()
  @RequirePermission('m5.deal.write')
  create(@Body() body: unknown, @Req() req: unknown, @Res({ passthrough: true }) reply: Reply) {
    reply.status(201);
    return this.s.licensors.create(toServiceContext(req), body);
  }

  @Patch(':id')
  @RequirePermission('m5.deal.write')
  patch(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.licensors.patch(toServiceContext(req), id(p), body);
  }

  @Post(':id/diligence/:itemCode')
  @RequirePermission('m5.deal.write')
  diligence(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const v = parseInput(m5DiligenceParamsSchema, p);
    return this.s.licensors.diligence(toServiceContext(req), v.id, v.itemCode, body);
  }
}

/** Sources et exécutions (M5-07). */
@Controller('api/v1/m5/sources')
export class M5SourcesController {
  constructor(@Inject(SERVICES) private readonly s: M5Services) {}

  @Get()
  @RequirePermission('m5.watch.read')
  async list(@Req() req: unknown) {
    const items = (await this.s.sources.list(toServiceContext(req))).map(sourceView);
    return { items, total: items.length };
  }

  @Get(':code/runs')
  @RequirePermission('m5.watch.read')
  async runs(@Param() p: unknown, @Req() req: unknown) {
    const items = (await this.s.sources.runs(toServiceContext(req), code(p))).map(runView);
    return { items, total: items.length };
  }

  @Post(':code/run')
  @RequirePermission('m5.source.run')
  run(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.sources.run(toServiceContext(req), code(p), body);
  }

  @Post(':code/upload')
  @RequirePermission('m5.source.upload')
  upload(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.sources.upload(toServiceContext(req), code(p), body);
  }

  @Patch(':code')
  @RequirePermission('m5.source.manage')
  async patch(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return sourceView(await this.s.sources.patch(toServiceContext(req), code(p), body));
  }
}

/** Registre des recherches (M5-08). */
@Controller('api/v1/m5/searches')
export class M5SearchesController {
  constructor(@Inject(SERVICES) private readonly s: M5Services) {}

  @Get()
  @RequirePermission('m5.watch.read')
  list(@Query() q: unknown, @Req() req: unknown) {
    return this.s.searches.list(toServiceContext(req), q);
  }

  @Get(':id')
  @RequirePermission('m5.watch.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.searches.get(toServiceContext(req), id(p));
  }

  @Post()
  @RequirePermission('m5.search.record')
  create(@Body() body: unknown, @Req() req: unknown, @Res({ passthrough: true }) reply: Reply) {
    reply.status(201);
    return this.s.searches.create(toServiceContext(req), body);
  }

  @Post(':id/link')
  @RequirePermission('m5.search.record')
  async link(
    @Param() p: unknown,
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    await this.s.searches.link(toServiceContext(req), id(p), body);
    reply.status(204);
  }
}

/** Veille concurrentielle : produits observés, liste de veille, alertes (M5-26). */
@Controller('api/v1/m5')
export class M5WatchController {
  constructor(@Inject(SERVICES) private readonly s: M5Services) {}

  @Get('watch/products')
  @RequirePermission('m5.watch.read')
  products(@Query() q: unknown, @Req() req: unknown) {
    return this.s.watch.products(toServiceContext(req), q);
  }

  @Get('watchlist')
  @RequirePermission('m5.watch.read')
  async watchlist(@Req() req: unknown) {
    const items = await this.s.watch.listEntries(toServiceContext(req));
    return { items, total: items.length };
  }

  @Post('watchlist')
  @RequirePermission('m5.watchlist.manage')
  async addEntry(
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    reply.status(201);
    return watchEntryView(await this.s.watch.addEntry(toServiceContext(req), body));
  }

  @Patch('watchlist/:id')
  @RequirePermission('m5.watchlist.manage')
  patchEntry(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.watch.patchEntry(toServiceContext(req), id(p), body);
  }

  @Get('alerts')
  @RequirePermission('m5.watch.read')
  alerts(@Query() q: unknown, @Req() req: unknown) {
    return this.s.watch.alerts(toServiceContext(req), q);
  }

  @Post('alerts/:id/triage')
  @RequirePermission('m5.alert.triage')
  async triage(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.watch.alertView(await this.s.watch.triage(toServiceContext(req), id(p), body));
  }
}

/** Veille réglementaire et questions aux autorités (M5-27). */
@Controller('api/v1/m5')
export class M5RegulatoryController {
  constructor(@Inject(SERVICES) private readonly s: M5Services) {}

  @Get('regulatory-items')
  @RequirePermission('m5.watch.read')
  list(@Query() q: unknown, @Req() req: unknown) {
    return this.s.regchanges.list(toServiceContext(req), q);
  }

  /** Route provisoire (hors catalogue) : défi `reviewed` de QA pour un impact `critical`. */
  @Post('regulatory-items/:id/review/challenge')
  @RequirePermission('m5.regchange.review_critical')
  challenge(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.regchanges.reviewChallenge(toServiceContext(req), id(p), body ?? {});
  }

  @Post('regulatory-items/:id/:action')
  @RequirePermission('m5.regchange.assess')
  act(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    const v = parseInput(m5RegItemActionParamsSchema, p);
    return this.s.regchanges.act(toServiceContext(req), v.id, v.action, body);
  }

  @Get('authority-questions')
  @RequirePermission('m5.authorization.read')
  questions(@Req() req: unknown) {
    return this.s.questions.list(toServiceContext(req));
  }

  @Get('authority-questions/:id')
  @RequirePermission('m5.authorization.read')
  question(@Param() p: unknown, @Req() req: unknown) {
    return this.s.questions.get(toServiceContext(req), id(p));
  }

  @Post('authority-questions')
  @RequirePermission('m5.question.manage')
  createQuestion(
    @Body() body: unknown,
    @Req() req: unknown,
    @Res({ passthrough: true }) reply: Reply,
  ) {
    reply.status(201);
    return this.s.questions.create(toServiceContext(req), body);
  }

  @Patch('authority-questions/:id')
  @RequirePermission('m5.question.manage')
  patchQuestion(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.questions.patch(toServiceContext(req), id(p), body);
  }
}

/** Import de la documentation antérieure (E15). */
@Controller('api/v1/m5/imports')
export class M5ImportsController {
  constructor(@Inject(SERVICES) private readonly s: M5Services) {}

  @Post('legacy')
  @RequirePermission('m5.legacy_import.run')
  legacy(@Body() body: unknown, @Req() req: unknown) {
    return this.s.legacyImport.run(toServiceContext(req), body);
  }
}

/** Contrôleurs de la veille et des concédants. */
export const M5_VEILLE_CONTROLLERS = [
  M5LicensorsController,
  M5SourcesController,
  M5SearchesController,
  M5WatchController,
  M5RegulatoryController,
  M5ImportsController,
];
