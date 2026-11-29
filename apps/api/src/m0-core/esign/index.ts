/**
 * Module Nest des signatures électroniques (lot M0-25). Il s'appuie sur les services transverses
 * exportés par `CoreModule` (autorisation sur la base, audit, bus, paramètres) : sans audit ni
 * bus, l'application ne démarre pas avec ce module (aucune signature sans audit, `CLAUDE.md` §2).
 *
 * ```ts
 * createApiApplication({ …, imports: [EsignApiModule.forRoot({ db, reauth })] });
 * ```
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { AuditService, AuthzService, EventBus, SettingsService } from '@biovigil/contracts';
import {
  EsignDeclarationService,
  PrismaEsignService,
  type PrismaEsignServiceDeps,
  type ReauthCoordinator,
  type ReauthStampStore,
} from '@biovigil/esign';
import type { PrismaClient } from '@prisma/client';
import { CORE_SERVICE_TOKENS } from '../core.module/tokens.js';
import { EsignController, EsignDeclarationController } from './esign.controller.js';
import { ESIGN_DECLARATION_SERVICE, ESIGN_REAUTH, ESIGN_SERVICE } from './tokens.js';

export * from './tokens.js';
export { reauthCompleteBodySchema } from './schemas.js';
export { EsignController, EsignDeclarationController } from './esign.controller.js';

/** Options du module. */
export interface EsignApiModuleOptions
  extends Pick<
    PrismaEsignServiceDeps,
    'rules' | 'designations' | 'sealer' | 'documentAttributes' | 'lifecycle' | 'onReauthLockout'
  > {
  db: PrismaClient;
  reauth: ReauthCoordinator;
  /** Preuves de réauthentification de la déclaration (Redis en production). */
  stamps?: ReauthStampStore;
  now?: () => Date;
}

/** Module des signatures. */
@Module({})
export class EsignApiModule {
  static forRoot(options: EsignApiModuleOptions): DynamicModule {
    return {
      module: EsignApiModule,
      controllers: [EsignController, EsignDeclarationController],
      providers: [
        { provide: ESIGN_REAUTH, useValue: options.reauth },
        {
          provide: ESIGN_SERVICE,
          inject: [
            CORE_SERVICE_TOKENS.authz,
            CORE_SERVICE_TOKENS.audit,
            CORE_SERVICE_TOKENS.events,
            { token: CORE_SERVICE_TOKENS.settings, optional: true },
          ],
          useFactory: (
            authz: AuthzService,
            audit: AuditService,
            events: EventBus,
            settings?: SettingsService,
          ) =>
            new PrismaEsignService({
              db: options.db,
              authz,
              audit,
              events,
              reauth: options.reauth,
              ...(settings ? { settings } : {}),
              ...(options.rules ? { rules: options.rules } : {}),
              ...(options.designations ? { designations: options.designations } : {}),
              ...(options.sealer ? { sealer: options.sealer } : {}),
              ...(options.documentAttributes
                ? { documentAttributes: options.documentAttributes }
                : {}),
              ...(options.lifecycle ? { lifecycle: options.lifecycle } : {}),
              ...(options.onReauthLockout ? { onReauthLockout: options.onReauthLockout } : {}),
              ...(options.now ? { now: options.now } : {}),
            }),
        },
        {
          provide: ESIGN_DECLARATION_SERVICE,
          inject: [
            CORE_SERVICE_TOKENS.audit,
            CORE_SERVICE_TOKENS.events,
            { token: CORE_SERVICE_TOKENS.settings, optional: true },
          ],
          useFactory: (audit: AuditService, events: EventBus, settings?: SettingsService) =>
            new EsignDeclarationService({
              db: options.db,
              audit,
              events,
              reauth: options.reauth,
              ...(settings ? { settings } : {}),
              ...(options.stamps ? { stamps: options.stamps } : {}),
              ...(options.now ? { now: options.now } : {}),
            }),
        },
      ],
      exports: [ESIGN_SERVICE, ESIGN_DECLARATION_SERVICE, ESIGN_REAUTH],
    };
  }
}
