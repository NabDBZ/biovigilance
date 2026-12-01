/**
 * Tâches dans l'API (lot M0-46) : `TasksModule` monte `PrismaTaskService` (`@biovigil/tasks`)
 * et ses endpoints. Il s'appuie sur la base, l'audit et le bus fournis à `CoreModule` (aucune
 * écriture sans audit, `CLAUDE.md` §2) ; les rôles des files sont lus en base quand
 * l'autorisation est `PrismaAuthzService`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { AuthzService, RequestContext, TaskTypeDef } from '@biovigil/contracts';
import { PrismaAuthzService } from '@biovigil/identity/authz';
import { PrismaTaskService, TASK_EXTRA_ROUTES } from '@biovigil/tasks';
import {
  CORE_MODULE_OPTIONS,
  CORE_SERVICE_TOKENS,
  type CoreModuleOptions,
} from '../core.module/index.js';
import { TasksController } from './tasks.controller.js';
import { TASK_SERVICE } from './tokens.js';

export { TasksController } from './tasks.controller.js';
export { TASK_SERVICE } from './tokens.js';
/** Endpoints ajoutés au catalogue (OpenAPI : `ApiModuleRegistration.routes`). */
export const TASK_ROUTES = TASK_EXTRA_ROUTES;

/** Options de `TasksModule.forRoot`. */
export interface TasksModuleOptions {
  /** Types de tâches déclarés par les modules (mode strict si fourni). */
  taskTypes?: readonly TaskTypeDef[];
}

/** Rôles RBAC effectifs lus en base (sinon : rôles de l'acteur). */
export function rolesResolver(
  authz: AuthzService,
): ((ctx: RequestContext) => Promise<readonly string[]>) | undefined {
  if (!(authz instanceof PrismaAuthzService)) return undefined;
  return async (ctx) => {
    if (ctx.actor.kind !== 'user') return ctx.actor.roles;
    const access = await authz.effectiveAccess(ctx.actor.id);
    return access.grants.map((g) => g.roleCode);
  };
}

/** Construit le service à partir des options du socle. */
export function createTaskService(
  core: CoreModuleOptions,
  authz: AuthzService,
  options: TasksModuleOptions = {},
): PrismaTaskService {
  const { db } = core;
  const audit = core.services?.audit;
  const events = core.services?.events;
  if (!db || !audit || !events) {
    throw new Error('TasksModule exige la base, l’audit et le bus d’événements du socle');
  }
  const rolesOf = rolesResolver(authz);
  return new PrismaTaskService({
    db,
    audit,
    events,
    authz,
    ...(rolesOf ? { rolesOf } : {}),
    ...(options.taskTypes ? { taskTypes: options.taskTypes } : {}),
    ...(core.now ? { now: core.now } : {}),
  });
}

/** Module Nest des tâches. */
@Module({})
export class TasksModule {
  static forRoot(options: TasksModuleOptions = {}): DynamicModule {
    return {
      module: TasksModule,
      controllers: [TasksController],
      providers: [
        {
          provide: TASK_SERVICE,
          inject: [CORE_MODULE_OPTIONS, CORE_SERVICE_TOKENS.authz],
          useFactory: (core: CoreModuleOptions, authz: AuthzService) =>
            createTaskService(core, authz, options),
        },
      ],
      exports: [TASK_SERVICE],
    };
  }
}
