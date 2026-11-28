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

/** Options de `CoreModule` vues par le contrôleur. */
export interface PlatformControllerOptions {
  config: ApiConfig;
  routes?: readonly ApiRouteDef[];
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
  ready(): Health {
    return { status: 'ok', checks: { api: 'ok' } };
  }

  private systemInfo(): SystemInfo {
    const { config } = this.options;
    return m0Api.systemInfoResponseSchema.parse({
      application: {
        version: API_VERSION,
        ...(config.APP_COMMIT_SHA ? { commitSha: config.APP_COMMIT_SHA } : {}),
      },
      contractsVersion: CONTRACTS_VERSION,
      components: componentVersions(),
      // Inventaire des migrations : lot M0-50.
      migrations: [],
      configHash: configHash(config),
      dataRegion: config.DATA_REGION,
    });
  }

  /** Inventaire (REQ-M0-003) : versions, région déclarée, empreinte de configuration ; aucun secret. */
  @Get('system/info')
  @RequirePermission('core.system.info')
  info(): SystemInfo {
    return this.systemInfo();
  }

  /** Chemin du catalogue M0 (`GET /api/v1/m0/system/info`). */
  @Get('m0/system/info')
  @RequirePermission('core.system.info')
  infoM0(): SystemInfo {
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
