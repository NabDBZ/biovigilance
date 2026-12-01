/**
 * Module Nest de M1 (cas individuels). Autonome tant que la coquille `apps/api` (M0-09) n'est pas
 * sur `main` : il reçoit ses dépendances de plateforme ({@link M1Platform}) par une fabrique qui
 * lit les jetons de M0 (`CORE_SERVICE_TOKENS` : audit, events, authz, pii…), son dépôt et sa
 * numérotation, puis expose les services de domaine sous les jetons {@link M1_TOKENS}.
 *
 * Les contrôleurs REST (`/api/v1/m1/...`, catalogue `M1_ROUTES`) sont branchés à l'intégration dans
 * `apps/api` (gardes RBAC et filtre d'erreurs de la coquille) : lot M1-34 et suivants.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type FactoryProvider, type Provider } from '@nestjs/common';
import { M1Flags, type M1FlagSource } from './common/flags.js';
import type { M1Platform } from './common/platform.js';
import { IcsrPiiCodec } from './crypto/pii-codec.js';
import type { NumberAllocator } from './numbering/numbering.js';
import type { IcsrRepository } from './store/repository.js';
import { IntakeService } from './validity/intake.service.js';
import { M1_SERVICE_FACTORIES } from './m1-icsr.providers.js';
import { M1_TOKENS, type M1ModuleOptions } from './common/tokens.js';
import { meddraProviders, type M1MeddraConfig } from './meddra/meddra.providers.js';
import { intakeProviders, type M1IntakeConfig } from './intake/intake.providers.js';
import { narrativeProviders } from './narrative/narrative.providers.js';
import { aggregateProviders } from './aggregate/aggregate.controller.js';
import type { ProductSubstanceResolver } from './aggregate/aggregate.service.js';
import { LITERATURE_PROVIDERS } from './intake/literature/literature.providers.js';
import { NULLIFICATION_PROVIDERS } from './nullification/nullification.providers.js';
import { M4_BRIDGE_PROVIDERS } from './m4-bridge/m4-bridge.providers.js';
import { duplicateProviders } from './duplicates/duplicates.providers.js';
import type { DuplicateStore } from './duplicates/store.js';
import { followUpProviders, type M1FollowUpConfig } from './followup/followup.providers.js';
import {
  connectorProviders,
  type M1ConnectorsConfig,
} from './intake/connectors/connectors.providers.js';
import { partnerProviders, type M1PartnersConfig } from './partners/partner.providers.js';
import { exportProviders, type M1ExportsConfig } from './exports/export.providers.js';
import { DASHBOARD_PROVIDERS } from './dashboards/dashboard.providers.js';
import { fallbackProviders } from './fallback/fallback.providers.js';
import type { FallbackStore } from './fallback/store.js';
import { CAUSALITY_PROVIDERS } from './causality/causality.providers.js';
import { submissionProviders } from './submission/submission.providers.js';
import type { M1SubmissionDeps } from './submission/submission.service.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M1FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M1IcsrModule.forRoot`. */
export interface M1IcsrModuleConfig {
  options: M1ModuleOptions;
  platform: M1Platform | M1FactoryDef<M1Platform>;
  repository: IcsrRepository | M1FactoryDef<IcsrRepository>;
  numbers: NumberAllocator | M1FactoryDef<NumberAllocator>;
  flagSource?: M1FlagSource;
  /** MedDRA (lots M1-13, M1-14) : dépôt et source des fichiers téléversés. */
  meddra?: M1MeddraConfig;
  /** Réception (lot M1-15) : boîte PV, pièces jointes, registre d'ingestion. */
  intake?: M1IntakeConfig;
  /** Soumission E2B (lot M1-27) : messages, client de M6, dépôt du XML, lecture des ACK. */
  submission?: M1SubmissionDeps;
  /** Connecteurs de réception (lot M1-16) : fichiers importés, index de l'extrait CV (doublures). */
  connectors?: M1ConnectorsConfig;
  /** Partenaires et concédants (lot M1-29) : annuaire, `TransferGuard`, fichiers, rapports. */
  partners?: M1PartnersConfig;
  /** Exports CIOMS I et listes linéaires (lot M1-30) : rendu par M0 documents. */
  exports?: M1ExportsConfig;
  /** Mode dégradé (lot M1-37) : dépôt des épisodes (en mémoire si absent). */
  fallback?: FallbackStore;
  /** Suivis (lot M1-25) : dépôt des demandes et dépôt documentaire des lettres. */
  followUps?: M1FollowUpConfig;
  /** Doublons (lot M1-18) : dépôt des candidats (en mémoire si absent). */
  duplicates?: DuplicateStore;
  /** Lecture agrégée (lot M1-32) : substances d'un produit (référentiel de M0). */
  aggregate?: { substancesOf?: ProductSubstanceResolver };
}

function provider<T>(token: string, def: T | M1FactoryDef<T>): Provider {
  const d = def as Partial<M1FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

/** Module Nest de M1. */
@Module({})
export class M1IcsrModule {
  static forRoot(config: M1IcsrModuleConfig): DynamicModule {
    const providers: Provider[] = [
      { provide: M1_TOKENS.options, useValue: config.options },
      provider(M1_TOKENS.platform, config.platform),
      provider(M1_TOKENS.repository, config.repository),
      provider(M1_TOKENS.numbers, config.numbers),
      { provide: M1_TOKENS.flags, useValue: new M1Flags(config.flagSource) },
      {
        provide: M1_TOKENS.codec,
        inject: [M1_TOKENS.platform],
        useFactory: (p: M1Platform) => new IcsrPiiCodec(p.pii),
      },
      {
        provide: M1_TOKENS.intakes,
        inject: [
          M1_TOKENS.platform,
          M1_TOKENS.repository,
          M1_TOKENS.numbers,
          M1_TOKENS.codec,
          M1_TOKENS.flags,
          M1_TOKENS.options,
        ],
        useFactory: (
          p: M1Platform,
          repo: IcsrRepository,
          numbers: NumberAllocator,
          codec: IcsrPiiCodec,
          flags: M1Flags,
          options: M1ModuleOptions,
        ) => new IntakeService(p, repo, numbers, codec, flags, options),
      },
      ...M1_SERVICE_FACTORIES,
      ...(config.meddra ? meddraProviders(config.meddra) : []),
      ...(config.intake ? intakeProviders(config.intake) : []),
      ...narrativeProviders(Boolean(config.meddra)),
      ...CAUSALITY_PROVIDERS,
      ...fallbackProviders(config.fallback),
      ...DASHBOARD_PROVIDERS,
      ...exportProviders(config.exports),
      ...partnerProviders(config.partners),
      ...connectorProviders(config.connectors),
      ...followUpProviders(config.followUps),
      ...duplicateProviders(config.duplicates),
      ...M4_BRIDGE_PROVIDERS,
      ...NULLIFICATION_PROVIDERS,
      ...LITERATURE_PROVIDERS,
      ...aggregateProviders(config.aggregate?.substancesOf),
      ...(config.submission ? submissionProviders(config.submission) : []),
    ];
    return {
      module: M1IcsrModule,
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}
