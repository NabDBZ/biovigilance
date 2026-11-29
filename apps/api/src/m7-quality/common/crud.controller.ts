/**
 * Fabrique de contrôleurs « CRUD » de M7 (`GET` liste, `POST`, `GET :id`, `PATCH :id`) et de
 * sous-ressources (`GET`/`POST /:id/<sous-chemin>`). Aucune route `DELETE` : les enregistrements
 * réglementés ne sont jamais supprimés.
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
  Patch,
  Post,
  Query,
  Req,
  type Type,
} from '@nestjs/common';
import type { RequestContext } from '@biovigil/contracts';
import { m7IdParamsSchema } from '@biovigil/contracts/m7';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';

/** Service d'une ressource. */
export interface M7CrudService {
  list(ctx: RequestContext, query: Record<string, string | undefined>): Promise<unknown>;
  create(ctx: RequestContext, body: unknown): Promise<unknown>;
  get(ctx: RequestContext, id: string): Promise<unknown>;
  patch(ctx: RequestContext, id: string, body: unknown): Promise<unknown>;
}

/** Service d'une sous-ressource (`/:id/<sub>`). */
export interface M7SubService {
  list(ctx: RequestContext, parentId: string): Promise<unknown>;
  create(ctx: RequestContext, parentId: string, body: unknown): Promise<unknown>;
}

/** Accès : permission, ou `session` quand le service contrôle (◐). */
type Access = string;

function access(a: Access): MethodDecorator {
  return a === 'session' ? RequireAccess('session') : RequirePermission(a);
}

/** Contrôleur CRUD sous `api/v1/m7/<path>`. */
export function crudController(
  path: string,
  token: string,
  perms: { read: Access; write: Access },
): Type {
  @Controller(`api/v1/m7/${path}`)
  class CrudController {
    constructor(@Inject(token) readonly svc: M7CrudService) {}

    @Get()
    @access(perms.read)
    list(@Query() q: Record<string, string | undefined>, @Req() req: unknown) {
      return this.svc.list(toServiceContext(req), q);
    }

    @Post()
    @HttpCode(201)
    @access(perms.write)
    create(@Body() body: unknown, @Req() req: unknown) {
      return this.svc.create(toServiceContext(req), body);
    }

    @Get(':id')
    @access(perms.read)
    get(@Param() params: unknown, @Req() req: unknown) {
      return this.svc.get(toServiceContext(req), m7IdParamsSchema.parse(params).id);
    }

    @Patch(':id')
    @access(perms.write)
    patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
      return this.svc.patch(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
    }
  }
  Object.defineProperty(CrudController, 'name', {
    value: `M7${path.replace(/\W/g, '_')}Controller`,
  });
  return CrudController;
}

/** Contrôleur d'une sous-ressource sous `api/v1/m7/<path>/:id/<sub>`. */
export function subController(
  path: string,
  sub: string,
  token: string,
  property: string,
  perms: { read: Access; write: Access },
): Type {
  @Controller(`api/v1/m7/${path}/:id/${sub}`)
  class SubController {
    constructor(@Inject(token) readonly owner: Record<string, M7SubService>) {}

    private get svc(): M7SubService {
      return this.owner[property] as M7SubService;
    }

    @Get()
    @access(perms.read)
    list(@Param() params: unknown, @Req() req: unknown) {
      return this.svc.list(toServiceContext(req), m7IdParamsSchema.parse(params).id);
    }

    @Post()
    @HttpCode(201)
    @access(perms.write)
    create(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
      return this.svc.create(toServiceContext(req), m7IdParamsSchema.parse(params).id, body);
    }
  }
  Object.defineProperty(SubController, 'name', {
    value: `M7${path.replace(/\W/g, '_')}_${sub.replace(/\W/g, '_')}Controller`,
  });
  return SubController;
}
