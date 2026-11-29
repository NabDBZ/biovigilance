/**
 * Conservation, gels juridiques, destruction contrôlée (lot M0-29) et paquets ZIP avec garde de
 * transfert (lot M0-28) dans l'API.
 *
 * Endpoints du catalogue M0 §7.2 : `POST /packages`, `POST /legal-holds`,
 * `POST /legal-holds/{id}/release`, `GET|POST /disposals`, `POST /disposals/{id}/approve|execute`.
 * Endpoints ajoutés (demande de contrat `2026-11-29-m0-retention-ui`) : `GET /legal-holds`,
 * `GET /retention/eligible`, `GET /retention-classes` (règles en vigueur, versionnées et
 * approuvées, exportables en CSV ; REQ-M0-054).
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
  Res,
  type DynamicModule,
} from '@nestjs/common';
import {
  buildPackageInputSchema,
  m0Api,
  pageRequestQuerySchema,
  uuidSchema,
  type ApiRouteDef,
  type AuthzService,
  type TxClient,
} from '@biovigil/contracts';
import { PackageBuilder, PrismaTransferGuard } from '@biovigil/documents/package';
import type { DocumentRepository } from '@biovigil/documents/repository';
import { PrismaRetentionService } from '@biovigil/documents/retention';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { SqlDataKeyStore, type SqlClient } from '@biovigil/security';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { CORE_SERVICE_TOKENS } from '../core.module/index.js';
import type { PlatformServices } from '../platform/index.js';

const RETENTION = 'biovigil:api:RetentionService';
const PACKAGES = 'biovigil:api:PackageBuilder';
const DB = 'biovigil:api:RetentionDb';

/** Vue d'une classe de conservation. */
export const retentionClassViewSchema = z
  .object({
    code: z.string(),
    version: z.number().int(),
    titleFr: z.string(),
    titleEn: z.string(),
    legalBasis: z.string(),
    trigger: z.string(),
    durationYears: z.number().int().nullable(),
    endAction: z.string(),
    approvedBy: uuidSchema.nullable(),
    approvedAt: z.string().nullable(),
  })
  .strict();

const eligibleSchema = z.array(
  z
    .object({
      id: uuidSchema,
      number: z.string(),
      title: z.string(),
      retentionClass: z.string(),
      retentionUntil: z.string().nullable(),
    })
    .strict(),
);

const BASE = '/api/v1/m0';
const ok = (schema: z.ZodTypeAny) => [{ status: 200, description: 'Succès', schema }];

/** Endpoints ajoutés par M0-29 (OpenAPI ; demande de contrat `2026-11-29-m0-retention-ui`). */
export const RETENTION_EXTRA_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/legal-holds`,
    operationId: 'listLegalHolds',
    summary: 'Lister les gels juridiques',
    access: 'core.legal_hold.manage',
    responses: ok(z.array(m0Api.legalHoldViewSchema)),
    tags: ['retention'],
  },
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/retention/eligible`,
    operationId: 'listEligibleForDisposal',
    summary: 'Documents admissibles à la destruction (conservation échue, sans gel)',
    access: 'core.disposal.request',
    responses: ok(eligibleSchema),
    tags: ['retention'],
  },
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/retention-classes`,
    operationId: 'listRetentionClasses',
    summary: 'Règles de conservation en vigueur (version, approbation ; CSV avec format=csv)',
    access: 'core.document.read',
    request: { query: z.object({ format: z.enum(['json', 'csv']).optional() }) },
    responses: [
      ...ok(z.array(retentionClassViewSchema)),
      { status: 200, description: 'CSV', contentType: 'text/csv' },
    ],
    tags: ['retention'],
  },
];

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Paquets ZIP. */
@Controller('api/v1/m0/packages')
export class PackagesController {
  constructor(@Inject(PACKAGES) private readonly builder: PackageBuilder) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('core.document.export')
  async build(@Body() body: unknown, @Req() req: unknown) {
    const input = buildPackageInputSchema.parse(body);
    return m0Api.packageResponseSchema.parse(
      await this.builder.buildPackage(toServiceContext(req), input),
    );
  }
}

/** Gels juridiques. */
@Controller('api/v1/m0/legal-holds')
export class LegalHoldsController {
  constructor(@Inject(RETENTION) private readonly service: PrismaRetentionService) {}

  @Get()
  @RequirePermission('core.legal_hold.manage')
  async list(@Req() req: unknown) {
    return this.service.listLegalHolds(toServiceContext(req));
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('core.legal_hold.manage')
  async place(@Body() body: unknown, @Req() req: unknown) {
    return this.service.placeLegalHold(
      toServiceContext(req),
      m0Api.legalHoldBodySchema.parse(body),
    );
  }

  @Post(':id/release')
  @HttpCode(200)
  @RequirePermission('core.legal_hold.manage')
  async release(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { reason } = m0Api.reasonBodySchema.parse(body);
    return this.service.releaseLegalHold(toServiceContext(req), id, reason);
  }
}

/** Demandes de destruction. */
@Controller('api/v1/m0/disposals')
export class DisposalsController {
  constructor(@Inject(RETENTION) private readonly service: PrismaRetentionService) {}

  @Get()
  @RequirePermission('core.disposal.request')
  async list(@Query() raw: unknown, @Req() req: unknown) {
    return this.service.listDisposals(toServiceContext(req), pageRequestQuerySchema.parse(raw));
  }

  @Post()
  @HttpCode(201)
  @RequirePermission('core.disposal.request')
  async request(@Body() body: unknown, @Req() req: unknown) {
    return this.service.requestDisposal(
      toServiceContext(req),
      m0Api.disposalBodySchema.parse(body),
    );
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('core.disposal.approve')
  async approve(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { signatureId } = m0Api.signatureRefBodySchema.parse(body);
    return this.service.approveDisposal(toServiceContext(req), id, signatureId);
  }

  @Post(':id/execute')
  @HttpCode(200)
  @RequirePermission('core.disposal.approve')
  async execute(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const { signatureId } = m0Api.signatureRefBodySchema.parse(body);
    return this.service.executeDisposal(toServiceContext(req), id, signatureId);
  }
}

/** Admissibilité et règles de conservation. */
@Controller('api/v1/m0')
export class RetentionController {
  constructor(
    @Inject(RETENTION) private readonly service: PrismaRetentionService,
    @Inject(DB) private readonly db: PrismaClient,
  ) {}

  @Get('retention/eligible')
  @RequirePermission('core.disposal.request')
  async eligible(@Req() req: unknown) {
    return eligibleSchema.parse(await this.service.eligibleDocuments(toServiceContext(req)));
  }

  @Get('retention-classes')
  @RequirePermission('core.document.read')
  async classes(
    @Query() raw: unknown,
    @Res({ passthrough: true }) res: { header(k: string, v: string): unknown },
  ) {
    const { format } = z.object({ format: z.enum(['json', 'csv']).optional() }).parse(raw);
    const rows = (await this.db.retentionClass.findMany({ orderBy: { code: 'asc' } })).map((r) =>
      retentionClassViewSchema.parse({
        ...r,
        approvedAt: r.approvedAt ? r.approvedAt.toISOString() : null,
      }),
    );
    if (format !== 'csv') return rows;
    const cols = Object.keys(retentionClassViewSchema.shape) as (keyof (typeof rows)[number])[];
    res.header('content-type', 'text/csv; charset=utf-8');
    res.header('content-disposition', 'attachment; filename="biovigil-conservation.csv"');
    return `\uFEFF${[cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n')}\r\n`;
  }
}

/** Dépendances du module. */
export interface RetentionApiDeps {
  db: PrismaClient;
  platform: PlatformServices;
  repository: DocumentRepository;
  now?: () => Date;
}

/** Module Nest de la conservation et des paquets. */
@Module({})
export class RetentionApiModule {
  static forRoot(deps: RetentionApiDeps): DynamicModule {
    return {
      module: RetentionApiModule,
      controllers: [
        PackagesController,
        LegalHoldsController,
        DisposalsController,
        RetentionController,
      ],
      providers: [
        { provide: DB, useValue: deps.db },
        {
          provide: RETENTION,
          inject: [CORE_SERVICE_TOKENS.authz],
          useFactory: (authz: AuthzService) =>
            new PrismaRetentionService({
              db: deps.db,
              audit: deps.platform.audit,
              events: deps.platform.events,
              authz,
              repository: deps.repository,
              files: {
                purge: (ctx, fileId, reason) => deps.platform.store.purge(ctx, fileId, reason),
              },
              keys: {
                destroy: (scope, disposalId, tx: TxClient) =>
                  new SqlDataKeyStore(tx as unknown as SqlClient).destroy(scope, disposalId),
              },
              ...(deps.now ? { now: deps.now } : {}),
            }),
        },
        {
          provide: PACKAGES,
          useFactory: () =>
            new PackageBuilder({
              repository: deps.repository,
              store: deps.platform.store,
              transferGuard: new PrismaTransferGuard({
                db: deps.db,
                ...(deps.now ? { now: deps.now } : {}),
              }),
              ...(deps.now ? { now: deps.now } : {}),
            }),
        },
      ],
    };
  }
}
