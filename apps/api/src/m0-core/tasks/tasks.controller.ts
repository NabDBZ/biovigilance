/**
 * Endpoints des tâches (M0 §7.2 ; lot M0-46) : ma file, « À faire aujourd'hui », retards,
 * consultation, création (`core.task.assign`) et actions (`claim`, `assign`, `block`,
 * `complete`, `cancel`). La garde contrôle l'endpoint ; le service contrôle la ressource (file,
 * assigné, double vérification).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { BiovigilError, m0Api, taskViewSchema, type UUID } from '@biovigil/contracts';
import {
  createTaskBodySchema,
  todayTasksQuerySchema,
  todayTasksResponseSchema,
  type PrismaTaskService,
} from '@biovigil/tasks';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { TASK_SERVICE } from './tokens.js';

const pageOfTasks = m0Api.tasksQuerySchema;

/** Tâches. */
@Controller('api/v1/m0/tasks')
export class TasksController {
  constructor(@Inject(TASK_SERVICE) private readonly tasks: PrismaTaskService) {}

  @Get('my')
  @RequireAccess('session')
  async my(@Query() query: unknown, @Req() req: unknown) {
    const q = pageOfTasks.parse(query);
    const page = await this.tasks.myQueue(
      toServiceContext(req),
      {
        ...(q.includeRoleQueues !== undefined ? { includeRoleQueues: q.includeRoleQueues } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.module ? { module: q.module } : {}),
      },
      { ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.limit ? { limit: q.limit } : {}) },
    );
    return { ...page, items: page.items.map((t) => taskViewSchema.parse(t)) };
  }

  @Get('today')
  @RequireAccess('session')
  async today(@Query() query: unknown, @Req() req: unknown) {
    const q = todayTasksQuerySchema.parse(query);
    const result = await this.tasks.today(
      toServiceContext(req),
      {
        ...(q.includeRoleQueues !== undefined ? { includeRoleQueues: q.includeRoleQueues } : {}),
        ...(q.module ? { module: q.module } : {}),
      },
      { ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.limit ? { limit: q.limit } : {}) },
    );
    return todayTasksResponseSchema.parse(result);
  }

  @Get('overdue')
  @RequireAccess('session')
  async overdue(@Query() query: unknown, @Req() req: unknown) {
    const q = pageOfTasks.parse(query);
    const page = await this.tasks.overduePage(
      toServiceContext(req),
      q.module ? { module: q.module } : {},
      { ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.limit ? { limit: q.limit } : {}) },
    );
    return { ...page, items: page.items.map((t) => taskViewSchema.parse(t)) };
  }

  @Get(':id')
  @RequireAccess('session')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return taskViewSchema.parse(await this.tasks.get(toServiceContext(req), id));
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('core.task.assign')
  async create(@Body() body: unknown, @Req() req: unknown) {
    const input = createTaskBodySchema.parse(body);
    return taskViewSchema.parse(await this.tasks.create(toServiceContext(req), input));
  }

  @Post(':id/claim')
  @HttpCode(200)
  @RequireAccess('session')
  async claim(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = this.action(params, body);
    return taskViewSchema.parse(await this.tasks.claim(toServiceContext(req), id));
  }

  @Post(':id/assign')
  @HttpCode(200)
  @RequirePermission('core.task.assign')
  async assign(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, input } = this.action(params, body);
    if (!input.to) throw new BiovigilError('VALIDATION', 'errors.tasks.assignee_required');
    const to = {
      ...(input.to.userId ? { userId: input.to.userId } : {}),
      ...(input.to.role ? { role: input.to.role } : {}),
    };
    return taskViewSchema.parse(
      await this.tasks.assign(toServiceContext(req), id, to, input.reason),
    );
  }

  @Post(':id/block')
  @HttpCode(200)
  @RequireAccess('session')
  async block(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, input } = this.action(params, body);
    return taskViewSchema.parse(
      await this.tasks.block(toServiceContext(req), id, input.reason ?? ''),
    );
  }

  @Post(':id/complete')
  @HttpCode(200)
  @RequireAccess('session')
  async complete(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, input } = this.action(params, body);
    return taskViewSchema.parse(
      await this.tasks.complete(toServiceContext(req), id, input.outcome),
    );
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequireAccess('session')
  async cancel(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, input } = this.action(params, body);
    return taskViewSchema.parse(
      await this.tasks.cancel(toServiceContext(req), id, input.reason ?? ''),
    );
  }

  private action(params: unknown, body: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = m0Api.taskActionBodySchema.parse(body ?? {});
    return { id: id as UUID, input };
  }
}
