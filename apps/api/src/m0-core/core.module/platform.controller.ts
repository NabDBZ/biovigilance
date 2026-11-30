/**
 * Endpoints de plateforme de la coquille : santé, inventaire (`/system/info`, sans secret) et
 * OpenAPI (servi en développement et en test seulement). Les lots M0-21 (`health/`) et M0-50
 * (`system/`) les reprendront.
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject } from '@nestjs/common';
import { BiovigilError, m0Api, type ApiRouteDef } from '@biovigil/contracts';
import { Public, RequireAccess, RequirePermission } from '@biovigil/identity/guard';
import type { z } from 'zod';
import { API_VERSION, CONTRACTS_VERSION, componentVersions } from '../context/app-info.js';
import { configHash, isDevelopmentLike, type ApiConfig } from './config.js';
import { CORE_MODULE_OPTIONS } from './tokens.js';
import { databaseProbe, readiness } from '../health/index.js';

/** Options de `CoreModule` vues par le contrôleur. */
export interface PlatformControllerOptions {
  config: ApiConfig;
  routes?: readonly ApiRouteDef[];
  /** Base (inventaire des migrations appliquées). */
  db?: { $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T> };
}

type Health = z.infer<typeof m0Api.healthResponseSchema>;
type SystemInfo = z.infer<typeof m0Api.systemInfoResponseSchema>;

/** Santé, inventaire, OpenAPI. */
@Controller('api/v1')
export class PlatformController {
  constructor(@Inject(CORE_MODULE_OPTIONS) private readonly options: PlatformControllerOptions) {}

  /** Sonde publique (aucune information interne). */
  @Get('health')
  @Public()
  health(): Health {
    return { status: 'ok' };
  }

  @Get('m0/health/live')
  @RequireAccess('internal')
  live(): Health {
    return { status: 'ok' };
  }

  @Get('m0/health/ready')
  @RequireAccess('internal')
  async ready(): Promise<Health> {
    // M0-21 : base vérifiée (`SELECT 1`) quand elle est fournie.
    return readiness(this.options.db ? { database: databaseProbe(this.options.db) } : {});
  }

  /** Migrations appliquées (`_prisma_migrations`), dans l'ordre ; vide sans base. */
  private async migrations(): Promise<string[]> {
    const db = this.options.db;
    if (!db) return [];
    try {
      const rows = await db.$queryRaw<{ migration_name: string }[]>`
        SELECT migration_name FROM _prisma_migrations
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        ORDER BY finished_at, migration_name`;
      return rows.map((r) => r.migration_name);
    } catch {
      return [];
    }
  }

  private async systemInfo(): Promise<SystemInfo> {
    const { config } = this.options;
    return m0Api.systemInfoResponseSchema.parse({
      application: {
        version: API_VERSION,
        ...(config.APP_COMMIT_SHA ? { commitSha: config.APP_COMMIT_SHA } : {}),
      },
      contractsVersion: CONTRACTS_VERSION,
      components: componentVersions(),
      migrations: await this.migrations(),
      configHash: configHash(config),
      dataRegion: config.DATA_REGION,
    });
  }

  /** Inventaire (REQ-M0-003) : versions, région déclarée, empreinte de configuration ; aucun secret. */
  @Get('system/info')
  @RequirePermission('core.system.info')
  info(): Promise<SystemInfo> {
    return this.systemInfo();
  }

  /** Chemin du catalogue M0 (`GET /api/v1/m0/system/info`). */
  @Get('m0/system/info')
  @RequirePermission('core.system.info')
  infoM0(): Promise<SystemInfo> {
    return this.systemInfo();
  }

  /** Document OpenAPI généré depuis `@biovigil/contracts/openapi` (développement et test). */
  @Get('openapi.json')
  @Public()
  async openapi(): Promise<unknown> {
    if (!isDevelopmentLike(this.options.config)) {
      throw new BiovigilError('NOT_FOUND', 'errors.http.404');
    }
    const { generateOpenApiDocument } = await import('@biovigil/contracts/openapi');
    return generateOpenApiDocument([...m0Api.M0_ROUTES, ...(this.options.routes ?? [])], {
      title: 'BioVigil — API',
      version: API_VERSION,
      description: 'Document généré depuis les contrats (aucune PII dans les erreurs).',
    });
  }
}
