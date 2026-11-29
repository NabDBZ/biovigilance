/**
 * Paramètres, flags et maîtrise des changements dans l'API (lot M0-50) : `PrismaSettingsService`
 * (contrat `SettingsService`, fourni aussi à `CoreModule` sous `CORE_SERVICE_TOKENS.settings`) et
 * ses endpoints.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigController } from './config.controller.js';
import type { PrismaSettingsService } from './settings.service.js';
import { SETTINGS_SERVICE } from './tokens.js';

export * from './defaults.js';
export * from './settings.service.js';
export * from './tokens.js';
export { ConfigController } from './config.controller.js';

/** Module Nest de la configuration. */
@Module({})
export class ConfigApiModule {
  static forRoot(service: PrismaSettingsService): DynamicModule {
    return {
      module: ConfigApiModule,
      controllers: [ConfigController],
      providers: [{ provide: SETTINGS_SERVICE, useValue: service }],
      exports: [SETTINGS_SERVICE],
    };
  }
}
