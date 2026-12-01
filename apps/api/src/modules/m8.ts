/**
 * Fabrique du module M8 (statistiques) pour l'assemblage de l'API.
 *
 * M8 est en lecture seule : il ne lit ni n'écrit la base d'un autre module (événements et API
 * d'agrégats seulement). Exige les services de plateforme de M0 (audit, bus, autorisation,
 * échéances, documents, esign) : sans eux, le module n'est pas monté (avertissement), jamais
 * partiellement. Monte aussi l'API d'agrégats de M0 (`/api/v1/m0/aggregate/...`, M0 n'ayant pas
 * de fabrique de module métier) et enregistre les consommateurs de projection (58 événements,
 * décision 2026-11-29b : le processus API héberge les consommateurs).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  CORE_SERVICE_TOKENS,
  type AuditService,
  type AuthzService,
  type Clock,
  type DeadlineService,
  type DocumentService,
  type EsignService,
  type EventBus,
  type ExportService,
  type ModuleCode,
  type ObjectStore,
  type SettingsService,
  type TxClient,
} from '@biovigil/contracts';
import { M8_MANIFEST, M8_ROUTES } from '@biovigil/contracts/m8';
import { Inject, Module, type DynamicModule, type OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { m0AggregateModule } from '../m0-core/aggregate/module.js';
import type { M8Platform, M8TransactionRunner } from '../m8-stats/common/platform.js';
import { M8StatsModule } from '../m8-stats/m8-stats.module.js';
import { PrismaProjectionStore } from '../m8-stats/projections/prisma-store.js';
import { registerM8Projections } from '../m8-stats/projections/subscriptions.js';
import { PrismaM8Store } from '../m8-stats/store/prisma-store.js';
import type { BusinessModuleFactory } from './index.js';

const opt = (token: string) => ({ token, optional: true });

/** Service absent : toute utilisation est refusée (valeur prudente), jamais un montage partiel. */
function unavailable<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get: () => async () => {
      throw new BiovigilError('INVALID_STATE', 'm8.errors.platform_service_unavailable', {
        service: name,
      });
    },
  });
}

/** Enregistre les consommateurs de projection au démarrage. */
class M8MountInit implements OnModuleInit {
  constructor(@Inject(ModuleRef) private readonly moduleRef: ModuleRef) {}

  onModuleInit(): void {
    const events = this.moduleRef.get<EventBus & { forModule(m: ModuleCode): EventBus }>(
      CORE_SERVICE_TOKENS.events,
      { strict: false },
    );
    registerM8Projections(
      events.forModule('m8'),
      (tx: TxClient) => new PrismaProjectionStore(tx as unknown as Prisma.TransactionClient),
    );
  }
}

/** Module Nest de montage de M8. */
@Module({})
class M8MountModule {
  static forRoot(input: { db: unknown }): DynamicModule {
    const db = input.db as ConstructorParameters<typeof PrismaM8Store>[0];
    const m8 = M8StatsModule.forRoot({
      store: new PrismaM8Store(db),
      platform: {
        inject: [
          CORE_SERVICE_TOKENS.clock,
          CORE_SERVICE_TOKENS.transactions,
          CORE_SERVICE_TOKENS.audit,
          CORE_SERVICE_TOKENS.events,
          CORE_SERVICE_TOKENS.authz,
          CORE_SERVICE_TOKENS.deadlines,
          CORE_SERVICE_TOKENS.storage,
          CORE_SERVICE_TOKENS.settings,
          opt(CORE_SERVICE_TOKENS.esign),
          opt(CORE_SERVICE_TOKENS.documents),
          opt(CORE_SERVICE_TOKENS.exports),
        ] as never,
        useFactory: ((
          clock: Clock,
          transactions: M8TransactionRunner,
          audit: AuditService,
          events: EventBus & { forModule(m: ModuleCode): EventBus },
          authz: AuthzService,
          deadlines: { forModule(m: ModuleCode): DeadlineService },
          storage: ObjectStore,
          settings: SettingsService,
          esign?: EsignService,
          documents?: DocumentService,
          exports?: ExportService,
        ): M8Platform => ({
          clock,
          transactions,
          audit,
          events: events.forModule('m8'),
          authz,
          deadlines: deadlines.forModule('m8'),
          storage,
          settings,
          esign: esign ?? unavailable<EsignService>('esign'),
          documents: documents ?? unavailable<DocumentService>('documents'),
          ...(exports ? { exports } : {}),
        })) as never,
      },
    });
    return {
      module: M8MountModule,
      imports: [m8, m0AggregateModule(db as never)],
      providers: [M8MountInit],
    };
  }
}

/** Fabrique de M8 pour le registre des modules métier. */
export const m8Module: BusinessModuleFactory = (ctx) => {
  if (!ctx.platformMounted) {
    ctx.warn('M8 non monté : services de plateforme absents ; manifeste enregistré');
    return { manifest: M8_MANIFEST };
  }
  return {
    manifest: M8_MANIFEST,
    routes: M8_ROUTES,
    nestModule: M8MountModule.forRoot({ db: ctx.db }),
  };
};
