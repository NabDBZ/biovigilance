/**
 * Module Nest autonome des endpoints REST de l'audit (`@biovigil/audit/nest`).
 *
 * L'application `apps/api` (lot M0-09) n'existe pas encore sur la branche de M0-19 : ce module
 * s'importe tel quel dans `apps/api/src/m0-core/audit/` à l'intégration. Il ne dépend que de deux
 * fournisseurs : le service d'audit et la résolution du `RequestContext` d'une requête (intergiciel
 * de M0-09). Les erreurs `BiovigilError` sont converties en HTTP par le filtre d'erreurs de M0-09.
 *
 * ```ts
 * AuditApiModule.forRoot({ service: audit, contextResolver: (req) => req.biovigilContext })
 * ```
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
import { BiovigilError, CORE_SERVICE_TOKENS, type RequestContext } from '@biovigil/contracts';
import { AuditHttpHandlers, type AuditApiService } from './handlers.js';

/** Jeton du service d'audit (`CORE_SERVICE_TOKENS.audit`, contrats 0.3.0). */
export const AUDIT_SERVICE_TOKEN = CORE_SERVICE_TOKENS.audit;
/** Jeton de la résolution du contexte de requête. */
export const AUDIT_CONTEXT_RESOLVER_TOKEN = 'biovigil:audit:RequestContextResolver';
const HANDLERS_TOKEN = 'biovigil:audit:HttpHandlers';

/** Résout le `RequestContext` d'une requête HTTP (posé par l'intergiciel de M0-09). */
export type RequestContextResolver = (req: unknown) => RequestContext | undefined;

/** Résolution par défaut : propriété `biovigilContext` de la requête ; refus si absente. */
export const defaultContextResolver: RequestContextResolver = (req) =>
  (req as { biovigilContext?: RequestContext } | undefined)?.biovigilContext;

/** Contrôleur REST `/api/v1/m0` de l'audit. */
@Controller('api/v1/m0')
export class AuditController {
  constructor(
    @Inject(HANDLERS_TOKEN) private readonly handlers: AuditHttpHandlers,
    @Inject(AUDIT_CONTEXT_RESOLVER_TOKEN) private readonly resolve: RequestContextResolver,
  ) {}

  private ctx(req: unknown): RequestContext {
    const ctx = this.resolve(req);
    if (!ctx) throw new BiovigilError('FORBIDDEN', 'errors.auth.context_missing');
    return ctx;
  }

  @Get('audit-events')
  async listAuditEvents(@Req() req: unknown, @Query() query: unknown) {
    return this.handlers.listAuditEvents(this.ctx(req), query);
  }

  @Get('audit-events/entity/:module/:type/:id')
  async getEntityAuditHistory(@Req() req: unknown, @Param() params: unknown) {
    return this.handlers.getEntityAuditHistory(this.ctx(req), params);
  }

  @Post('audit-events/exports')
  @HttpCode(202)
  async exportAuditEvents(@Req() req: unknown, @Body() body: unknown) {
    return this.handlers.exportAuditEvents(this.ctx(req), body);
  }

  @Post('audit-chain/verify')
  @HttpCode(200)
  async verifyAuditChain(@Req() req: unknown, @Body() body: unknown) {
    return this.handlers.verifyAuditChain(this.ctx(req), body);
  }

  @Get('auth-events')
  async listAuthEvents(@Req() req: unknown, @Query() query: unknown) {
    return this.handlers.listAuthEvents(this.ctx(req), query);
  }
}

/** Options du module. */
export interface AuditApiModuleOptions {
  service: AuditApiService;
  contextResolver?: RequestContextResolver;
}

/** Module Nest des endpoints de l'audit. */
@Module({})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- forme imposée par Nest (module dynamique)
export class AuditApiModule {
  static forRoot(options: AuditApiModuleOptions): DynamicModule {
    return {
      module: AuditApiModule,
      controllers: [AuditController],
      providers: [
        { provide: AUDIT_SERVICE_TOKEN, useValue: options.service },
        {
          provide: AUDIT_CONTEXT_RESOLVER_TOKEN,
          useValue: options.contextResolver ?? defaultContextResolver,
        },
        {
          provide: HANDLERS_TOKEN,
          useFactory: (service: AuditApiService) => new AuditHttpHandlers(service),
          inject: [AUDIT_SERVICE_TOKEN],
        },
      ],
      exports: [AUDIT_SERVICE_TOKEN],
    };
  }
}
