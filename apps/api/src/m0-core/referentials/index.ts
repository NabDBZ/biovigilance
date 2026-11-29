/**
 * Référentiels dans l'API (lot M0-42) : `ReferentialsModule` monte le service des référentiels
 * (`PrismaReferentialService`, contrat `ReferentialService` sous `CORE_SERVICE_TOKENS.referentials`),
 * les jours fériés (saisis puis approuvés) et les autorisations de communication hors Québec, avec
 * leurs endpoints. Il s'appuie sur la base, l'audit et le bus fournis à `CoreModule` (aucune
 * écriture sans audit, `CLAUDE.md` §2).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import { m0Api, type AuthzService } from '@biovigil/contracts';
import {
  CORE_MODULE_OPTIONS,
  CORE_SERVICE_TOKENS,
  type CoreModuleOptions,
} from '../core.module/index.js';
import { rolesResolver } from '../tasks/index.js';
import { HolidayCalendarService } from './holiday.service.js';
import { HolidaysController } from './holidays.controller.js';
import { PrismaReferentialService } from './referential.service.js';
import { ReferentialsController } from './referentials.controller.js';
import { TransferAuthorizationService } from './transfer-authorization.service.js';
import { TransferAuthorizationsController } from './transfer-authorizations.controller.js';
import { HOLIDAY_SERVICE, REFERENTIAL_SERVICE, TRANSFER_AUTHORIZATION_SERVICE } from './tokens.js';

export * from './entity-types.js';
export * from './referential.service.js';
export * from './holiday.service.js';
export * from './transfer-authorization.service.js';
export * from './tokens.js';
export { ReferentialsController } from './referentials.controller.js';
export { HolidaysController } from './holidays.controller.js';
export { TransferAuthorizationsController } from './transfer-authorizations.controller.js';

/** Endpoints ajoutés au catalogue (OpenAPI : `ApiModuleRegistration.routes`). */
export const REFERENTIAL_ROUTES = m0Api.referentials.M0_REFERENTIAL_ROUTES;

function coreDeps(core: CoreModuleOptions) {
  const { db } = core;
  const audit = core.services?.audit;
  const events = core.services?.events;
  if (!db || !audit || !events) {
    throw new Error('ReferentialsModule exige la base, l’audit et le bus d’événements du socle');
  }
  return { db, audit, events, ...(core.now ? { now: core.now } : {}) };
}

/** Module Nest des référentiels. */
@Module({})
export class ReferentialsModule {
  static forRoot(): DynamicModule {
    const inject = [CORE_MODULE_OPTIONS, CORE_SERVICE_TOKENS.authz];
    return {
      module: ReferentialsModule,
      controllers: [ReferentialsController, HolidaysController, TransferAuthorizationsController],
      providers: [
        {
          provide: REFERENTIAL_SERVICE,
          inject,
          useFactory: (core: CoreModuleOptions, authz: AuthzService) =>
            new PrismaReferentialService({ ...coreDeps(core), authz }),
        },
        {
          provide: HOLIDAY_SERVICE,
          inject,
          useFactory: (core: CoreModuleOptions, authz: AuthzService) => {
            const rolesOf = rolesResolver(authz);
            return new HolidayCalendarService({
              ...coreDeps(core),
              authz,
              ...(rolesOf ? { rolesOf } : {}),
            });
          },
        },
        {
          provide: TRANSFER_AUTHORIZATION_SERVICE,
          inject,
          useFactory: (core: CoreModuleOptions, authz: AuthzService) => {
            const { db, audit, now } = coreDeps(core);
            return new TransferAuthorizationService({
              db,
              audit,
              authz,
              ...(now ? { now } : {}),
            });
          },
        },
      ],
      exports: [REFERENTIAL_SERVICE, HOLIDAY_SERVICE, TRANSFER_AUTHORIZATION_SERVICE],
    };
  }
}
