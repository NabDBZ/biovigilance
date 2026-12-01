/**
 * Contrôleurs REST de M8 (`/api/v1/m8/...`, catalogue `M8_ROUTES`, spec §7). La garde de la
 * coquille contrôle la permission de la route ; les services revérifient la permission et les
 * règles métier (petits nombres, signataire distinct, etc.). Aucune PII dans les réponses.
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
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { M8Services } from './services.js';

/** Jeton des services de M8. */
export const M8_SERVICES = 'biovigil:m8:Services';

interface Reply {
  header(name: string, value: string): Reply;
  send(body: unknown): unknown;
}

/** Définitions, séries, tableaux de bord et passage au détail. */
@Controller('api/v1/m8')
export class M8QueryController {
  constructor(@Inject(M8_SERVICES) private readonly s: M8Services) {}

  @Get('metrics')
  @RequirePermission('m8.definition.read')
  metrics(@Req() req: unknown) {
    return this.s.query.metrics(toServiceContext(req));
  }

  @Get('metrics/:code/series')
  @RequirePermission('m8.dashboard.read')
  series(@Param('code') code: string, @Query() q: unknown, @Req() req: unknown) {
    return this.s.query.series(toServiceContext(req), code, q);
  }

  @Get('dashboards/products')
  @RequirePermission('m8.dashboard.read')
  products(@Query() q: unknown, @Req() req: unknown) {
    return this.s.query.dashboard(toServiceContext(req), 'products', q);
  }

  @Get('dashboards/protocols')
  @RequirePermission('m8.dashboard.read')
  protocols(@Query() q: unknown, @Req() req: unknown) {
    return this.s.query.dashboard(toServiceContext(req), 'protocols', q);
  }

  @Get('dashboards/compliance')
  @RequirePermission('m8.dashboard.read')
  compliance(@Query() q: unknown, @Req() req: unknown) {
    return this.s.query.dashboard(toServiceContext(req), 'compliance', q);
  }

  @Get('drilldown/:code')
  @RequirePermission('m8.drilldown.read')
  drilldown(@Param('code') code: string, @Query() q: unknown, @Req() req: unknown) {
    return this.s.query.drilldown(toServiceContext(req), code, q);
  }
}

/** Exports. */
@Controller('api/v1/m8/exports')
export class M8ExportsController {
  constructor(@Inject(M8_SERVICES) private readonly s: M8Services) {}

  @Post()
  @RequirePermission('m8.export.internal')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.s.exports.create(toServiceContext(req), body);
  }

  @Get(':id/file')
  @RequirePermission('m8.export.internal')
  async file(@Param() params: unknown, @Req() req: unknown, @Res() reply: Reply) {
    const f = await this.s.exports.download(toServiceContext(req), params);
    return reply
      .header('content-type', f.mime)
      .header('content-disposition', `attachment; filename="${f.fileName}"`)
      .header('cache-control', 'no-store')
      .send(Buffer.from(f.bytes));
  }
}

/** Instantanés. */
@Controller('api/v1/m8/snapshots')
export class M8SnapshotsController {
  constructor(@Inject(M8_SERVICES) private readonly s: M8Services) {}

  @Get()
  @RequirePermission('m8.dashboard.read')
  list(@Req() req: unknown) {
    return this.s.snapshots.list(toServiceContext(req));
  }

  @Post()
  @RequirePermission('m8.snapshot.manage')
  create(@Body() body: unknown, @Req() req: unknown) {
    return this.s.snapshots.create(toServiceContext(req), body);
  }

  @Get(':id')
  @RequirePermission('m8.dashboard.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.s.snapshots.get(toServiceContext(req), params);
  }

  @Post(':id/freeze')
  @HttpCode(200)
  @RequirePermission('m8.snapshot.manage')
  freeze(@Param() params: unknown, @Req() req: unknown) {
    return this.s.snapshots.freeze(toServiceContext(req), params);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission('m8.snapshot.manage')
  submit(@Param() params: unknown, @Req() req: unknown) {
    return this.s.snapshots.submit(toServiceContext(req), params);
  }

  @Post(':id/return')
  @HttpCode(200)
  @RequirePermission('m8.snapshot.sign')
  returnToAuthor(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.snapshots.returnToAuthor(toServiceContext(req), params, body);
  }

  @Post(':id/sign-challenge')
  @HttpCode(200)
  @RequirePermission('m8.snapshot.sign')
  signChallenge(@Param() params: unknown, @Req() req: unknown) {
    return this.s.snapshots.signChallenge(toServiceContext(req), params);
  }

  @Post(':id/sign')
  @HttpCode(200)
  @RequirePermission('m8.snapshot.sign')
  sign(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.snapshots.sign(toServiceContext(req), params, body);
  }

  @Post(':id/supersede')
  @HttpCode(200)
  @RequirePermission('m8.snapshot.supersede')
  supersede(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.snapshots.supersede(toServiceContext(req), params, body);
  }
}

/** Rapports mensuels à la direction. */
@Controller('api/v1/m8/exec-reports')
export class M8ExecReportsController {
  constructor(@Inject(M8_SERVICES) private readonly s: M8Services) {}

  @Get()
  @RequirePermission('m8.exec_report.read')
  list(@Req() req: unknown) {
    return this.s.execReports.list(toServiceContext(req));
  }

  @Get(':month')
  @RequirePermission('m8.exec_report.read')
  get(@Param() params: unknown, @Req() req: unknown) {
    return this.s.execReports.get(toServiceContext(req), params);
  }

  @Post(':month/generate')
  @HttpCode(200)
  @RequirePermission('m8.job.run')
  generate(@Param() params: unknown, @Req() req: unknown) {
    return this.s.execReports.generate(toServiceContext(req), params);
  }

  @Post(':month/sign-challenge')
  @HttpCode(200)
  @RequirePermission('m8.exec_report.sign')
  signChallenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.execReports.signChallenge(toServiceContext(req), params, body);
  }

  @Post(':month/sign')
  @HttpCode(200)
  @RequirePermission('m8.exec_report.sign')
  sign(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.execReports.sign(toServiceContext(req), params, body);
  }

  @Post(':month/distribute')
  @HttpCode(200)
  @RequirePermission('m8.exec_report.distribute')
  distribute(@Param() params: unknown, @Req() req: unknown) {
    return this.s.execReports.distribute(toServiceContext(req), params);
  }
}

/** Définitions d'indicateurs. */
@Controller('api/v1/m8/metric-definitions')
export class M8DefinitionsController {
  constructor(@Inject(M8_SERVICES) private readonly s: M8Services) {}

  @Post()
  @RequirePermission('m8.definition.author')
  draft(@Body() body: unknown, @Req() req: unknown) {
    return this.s.definitions.draft(toServiceContext(req), body);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission('m8.definition.author')
  submit(@Param('id') id: string, @Req() req: unknown) {
    return this.s.definitions.submit(toServiceContext(req), id);
  }

  @Post(':id/approve-challenge')
  @HttpCode(200)
  @RequirePermission('m8.definition.approve')
  challenge(@Param('id') id: string, @Req() req: unknown) {
    return this.s.definitions.challenge(toServiceContext(req), id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('m8.definition.approve')
  approve(@Param('id') id: string, @Body() body: unknown, @Req() req: unknown) {
    return this.s.definitions.approve(toServiceContext(req), id, body);
  }
}

/** Contrôleurs de M8. */
export const M8_CONTROLLERS = [
  M8QueryController,
  M8ExportsController,
  M8SnapshotsController,
  M8ExecReportsController,
  M8DefinitionsController,
];
