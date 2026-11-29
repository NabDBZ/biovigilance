/**
 * Espace inspecteur dans l'API (lot M0-22) : sessions d'inspection (`/inspection-sessions`,
 * catalogue M0 §7.2) et endpoints ajoutés (demande de contrat `2026-11-29-m0-inspection-ui`) :
 * consultation d'une session par son inspecteur, ses sessions, export d'audit remis pendant la
 * session, échantillon de revue de la piste d'audit (REQ-M0-024).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Param,
  Post,
  Query,
  Req,
  type DynamicModule,
} from '@nestjs/common';
import {
  AUDIT_EXPORT_FORMATS,
  auditEventViewSchema,
  auditQuerySchema,
  auditActionSchema,
  isoInstantSchema,
  m0Api,
  moduleCodeSchema,
  pageRequestQuerySchema,
  uuidSchema,
  type ApiRouteDef,
  type AuditService,
  type AuthzService,
  type EventBus,
} from '@biovigil/contracts';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import {
  CORE_MODULE_OPTIONS,
  CORE_SERVICE_TOKENS,
  type CoreModuleOptions,
} from '../core.module/index.js';
import { InspectionService } from './service.js';

export * from './service.js';

/** Jeton du service. */
export const INSPECTION_SERVICE = 'biovigil:api:InspectionService';

/** Corps de `POST /inspection-sessions/{id}/audit-exports`. */
export const sessionAuditExportBodySchema = z
  .object({ filter: auditQuerySchema, format: z.enum(AUDIT_EXPORT_FORMATS) })
  .strict();

/** Chaîne de requête de `GET /audit-review/sample`. */
export const auditReviewSampleQuerySchema = z.object({
  from: isoInstantSchema,
  to: isoInstantSchema,
  size: z.coerce.number().int().min(1).max(200).optional(),
  seed: z.coerce.number().int().min(0).max(2_147_483_647).optional(),
  module: moduleCodeSchema.optional(),
});

/** Réponse de l'échantillon de revue. */
export const auditReviewSampleSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    seed: z.number().int(),
    population: z.number().int(),
    sample: z.array(auditEventViewSchema),
    targeted: z.array(z.object({ action: auditActionSchema, count: z.number().int() }).strict()),
  })
  .strict();

const BASE = '/api/v1/m0';
const ok = (schema: z.ZodTypeAny, status = 200) => [{ status, description: 'Succès', schema }];

/** Endpoints ajoutés par M0-22 (OpenAPI ; demande de contrat `2026-11-29-m0-inspection-ui`). */
export const INSPECTION_EXTRA_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/inspection-sessions/mine`,
    operationId: 'listMyInspectionSessions',
    summary: "Sessions d'inspection de l'inspecteur connecté",
    access: 'session',
    responses: ok(z.array(m0Api.inspectionSessionViewSchema)),
    tags: ['inspection'],
  },
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/inspection-sessions/{id}`,
    operationId: 'getInspectionSession',
    summary: "Consulter une session d'inspection (gestionnaire ou inspecteur de la session)",
    access: 'session',
    request: { params: z.object({ id: uuidSchema }) },
    responses: ok(m0Api.inspectionSessionViewSchema),
    tags: ['inspection'],
  },
  {
    module: 'm0',
    method: 'post',
    path: `${BASE}/inspection-sessions/{id}/audit-exports`,
    operationId: 'exportAuditForInspection',
    summary: "Exporter la piste d'audit pendant une session (élément remis)",
    access: 'core.audit.export',
    request: { params: z.object({ id: uuidSchema }), body: sessionAuditExportBodySchema },
    responses: ok(
      z.object({ exportId: uuidSchema, session: m0Api.inspectionSessionViewSchema }).strict(),
      201,
    ),
    events: ['core.export.generated'],
    tags: ['inspection'],
  },
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/audit-review/sample`,
    operationId: 'auditReviewSample',
    summary: "Échantillon aléatoire reproductible et filtres ciblés pour la revue de l'audit",
    access: 'core.audit.read',
    request: { query: auditReviewSampleQuerySchema },
    responses: ok(auditReviewSampleSchema),
    tags: ['audit'],
  },
];

/** Sessions d'inspection. */
@Controller('api/v1/m0/inspection-sessions')
export class InspectionController {
  constructor(@Inject(INSPECTION_SERVICE) private readonly service: InspectionService) {}

  @Get()
  @RequirePermission('core.inspection.manage')
  async list(@Query() raw: unknown, @Req() req: unknown) {
    const q = pageRequestQuerySchema.parse(raw);
    return this.service.list(toServiceContext(req), q);
  }

  @Get('mine')
  @RequireAccess('session')
  async mine(@Req() req: unknown) {
    return this.service.mine(toServiceContext(req));
  }

  @Get(':id')
  @RequireAccess('session')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.get(toServiceContext(req), id);
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('core.inspection.manage')
  async open(@Body() body: unknown, @Req() req: unknown) {
    return this.service.open(toServiceContext(req), m0Api.inspectionSessionBodySchema.parse(body));
  }

  @Post(':id/items')
  @HttpCode(200)
  @RequirePermission('core.inspection.manage')
  async addItem(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.addItem(
      toServiceContext(req),
      id,
      m0Api.inspectionItemBodySchema.parse(body),
    );
  }

  @Post(':id/audit-exports')
  @HttpCode(201)
  @RequirePermission('core.audit.export')
  async exportAudit(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const input = sessionAuditExportBodySchema.parse(body);
    return this.service.exportForSession(toServiceContext(req), id, input.filter, input.format);
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequirePermission('core.inspection.manage')
  async close(@Param() params: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return this.service.close(toServiceContext(req), id);
  }
}

/** Revue de la piste d'audit. */
@Controller('api/v1/m0/audit-review')
export class AuditReviewController {
  constructor(@Inject(INSPECTION_SERVICE) private readonly service: InspectionService) {}

  @Get('sample')
  @RequirePermission('core.audit.read')
  async sample(@Query() raw: unknown, @Req() req: unknown) {
    const q = auditReviewSampleQuerySchema.parse(raw);
    return auditReviewSampleSchema.parse(await this.service.reviewSample(toServiceContext(req), q));
  }
}

/** Module Nest de l'espace inspecteur. */
@Module({})
export class InspectionApiModule {
  static forRoot(deps: { db: PrismaClient; audit: AuditService; events: EventBus }): DynamicModule {
    return {
      module: InspectionApiModule,
      controllers: [InspectionController, AuditReviewController],
      providers: [
        {
          provide: INSPECTION_SERVICE,
          inject: [CORE_MODULE_OPTIONS, CORE_SERVICE_TOKENS.authz],
          useFactory: (core: CoreModuleOptions, authz: AuthzService) =>
            new InspectionService({
              ...deps,
              authz,
              ...(core.now ? { now: core.now } : {}),
            }),
        },
      ],
      exports: [INSPECTION_SERVICE],
    };
  }
}
