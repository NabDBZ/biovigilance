/**
 * Hôte commun des **API d'agrégats** des modules sources (M0, M2 à M7) lues par M8
 * (DC-M8-02, `docs/contract-requests/2026-11-28-m8-api-agregats.md`).
 *
 * Chaque module source fournit seulement des *lecteurs* (une fonction par endpoint) qui lisent
 * sa propre base en lecture seule et renvoient des éléments sans PII ; l'hôte valide la requête
 * (`asOf` par défaut : maintenant, renvoyé dans la réponse), regroupe en ordre déterministe
 * (`buildAggregateResponse`), refuse toute dimension interdite ou non déclarée
 * (`aggregateIssues`) et monte le contrôleur `GET /api/v1/<module>/aggregate/:endpoint` sous la
 * permission technique `<module>.aggregate.read`.
 *
 * @packageDocumentation
 */
import { BiovigilError, type RequestContext } from '@biovigil/contracts';
import {
  aggregateIssues,
  aggregateQuerySchema,
  aggregateResponseSchema,
  buildAggregateResponse,
  findAggregateEndpoint,
  type AggregateItem,
  type AggregateQuery,
  type AggregateResponse,
} from '@biovigil/contracts/m8';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import {
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Query,
  Req,
  type DynamicModule,
  type Type,
} from '@nestjs/common';

/** Module source d'une API d'agrégats. */
export type AggregateSourceModule = 'm0' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7';

/** Contexte d'un lecteur : accès en lecture au client de base du module et instant de gel. */
export interface AggregateReadContext<Db> {
  db: Db;
  /** Contexte de la requête HTTP (absent hors HTTP) : pour les lecteurs qui appellent un service. */
  request?: RequestContext;
  /** Instant de gel (`asOf`) : seuls les enregistrements créés avant sont lus. */
  asOf: Date;
  /** Début et fin de période (dates civiles HE), si fournis. */
  from?: string;
  to?: string;
}

/** Lecteur d'un endpoint : renvoie des éléments (dimensions déclarées, sans PII). */
export type AggregateReader<Db> = (ctx: AggregateReadContext<Db>) => Promise<AggregateItem[]>;

/** Lecteurs d'un module, par nom d'endpoint (`foreign-actions`, `sales`…). */
export type AggregateReaders<Db> = Readonly<Record<string, AggregateReader<Db>>>;

/** Niveau de reproductibilité déclaré par un module. */
export type Reproducibility = AggregateResponse['reproducibility'];

/** Service d'agrégats d'un module. */
export class AggregateHostService<Db> {
  constructor(
    private readonly module: AggregateSourceModule,
    private readonly db: Db,
    private readonly readers: AggregateReaders<Db>,
    private readonly reproducibility: Reproducibility = 'created_before_as_of',
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Endpoints servis. */
  endpoints(): string[] {
    return Object.keys(this.readers).sort();
  }

  /** Lit un endpoint ; l'`asOf` est fixé à maintenant s'il manque (puis renvoyé). */
  async read(
    endpoint: string,
    rawQuery: unknown,
    request?: RequestContext,
  ): Promise<AggregateResponse> {
    const def = findAggregateEndpoint(this.module, endpoint);
    const reader = this.readers[endpoint];
    if (!def || !reader) throw new BiovigilError('NOT_FOUND', 'm8.errors.aggregate_unknown');
    const q = (rawQuery ?? {}) as Record<string, unknown>;
    const parsed = aggregateQuerySchema.safeParse({
      ...q,
      asOf: q.asOf ?? this.now().toISOString(),
    });
    if (!parsed.success) throw new BiovigilError('VALIDATION', 'm8.errors.aggregate_query');
    const query: AggregateQuery = parsed.data;
    const items = await reader({
      db: this.db,
      ...(request ? { request } : {}),
      asOf: new Date(query.asOf),
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
    });
    const res = buildAggregateResponse(def, query, items, this.reproducibility);
    if (aggregateIssues(res, def).length > 0) {
      throw new BiovigilError('INVALID_STATE', 'm8.errors.aggregate_issue');
    }
    return aggregateResponseSchema.parse(res);
  }
}

/** Configuration du module d'agrégats d'un module source. */
export interface AggregateModuleConfig<Db> {
  module: AggregateSourceModule;
  /** Client de base, ou fabrique recevant des jetons du module hôte (`imports`). */
  db: Db | { inject: string[]; useFactory: (...deps: never[]) => Db };
  /** Modules importés (pour `db.inject`). */
  imports?: (Type | DynamicModule)[];
  readers: AggregateReaders<Db>;
  reproducibility?: Reproducibility;
  now?: () => Date;
}

/** Module Nest d'agrégats (contrôleur + service) d'un module source. */
export function aggregateNestModule<Db>(config: AggregateModuleConfig<Db>): DynamicModule {
  const permission = `${config.module === 'm0' ? 'core' : config.module}.aggregate.read`;
  const token = `biovigil:${config.module}:AggregateHost`;
  const dbFactory =
    typeof config.db === 'object' && config.db !== null && 'useFactory' in config.db
      ? (config.db as { inject: string[]; useFactory: (...deps: never[]) => Db })
      : undefined;

  @Controller(`api/v1/${config.module}/aggregate`)
  class AggregateHostController {
    constructor(@Inject(token) private readonly service: AggregateHostService<Db>) {}

    @Get(':endpoint')
    @RequirePermission(permission)
    get(@Param('endpoint') endpoint: string, @Query() query: unknown, @Req() req: unknown) {
      return this.service.read(endpoint, query, toServiceContext(req));
    }
  }

  @Module({})
  class AggregateHostModule {}

  return {
    module: AggregateHostModule,
    imports: config.imports ?? [],
    controllers: [AggregateHostController],
    providers: [
      {
        provide: token,
        inject: dbFactory?.inject ?? [],
        useFactory: (...deps: never[]) =>
          new AggregateHostService(
            config.module,
            dbFactory ? dbFactory.useFactory(...deps) : (config.db as Db),
            config.readers,
            config.reproducibility,
            config.now,
          ),
      },
    ],
  };
}

/** Compose le module Nest d'un module source avec son module d'agrégats. */
export function withAggregates(
  base: Type | DynamicModule | undefined,
  aggregates: DynamicModule,
): DynamicModule {
  @Module({})
  class WithAggregates {}
  return { module: WithAggregates, imports: [...(base ? [base] : []), aggregates] };
}
