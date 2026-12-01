/**
 * Module Nest de M6 (soumissions). Autonome : il reçoit ses dépendances de plateforme
 * ({@link M6Platform}), son dépôt ({@link M6Store}), son transport AS2 et ses options par
 * `forRoot` (valeur ou fabrique sur les jetons de M0), puis expose ses services sous
 * {@link M6_TOKENS} et ses contrôleurs sous `/api/v1/m6`. Il n'est **pas** monté dans
 * `main.ts` : la coquille l'enregistre (`ApiModuleRegistration` : `manifest: M6_MANIFEST`,
 * `nestModule: M6SubmissionsModule.forRoot(...)`, `routes: M6_ROUTES`).
 *
 * @packageDocumentation
 */
import {
  Inject,
  Module,
  Optional,
  type DynamicModule,
  type FactoryProvider,
  type OnModuleInit,
  type Provider,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { RequestContext } from '@biovigil/contracts';
import type { As2Transport } from '@biovigil/gateway';
import type { M6ModuleOptions } from './common/options.js';
import type { M6Platform } from './common/platform.js';
import { M6_TOKENS } from './common/tokens.js';
import { CertificatesController } from './certificates/certificates.controller.js';
import {
  InboundAs2Controller,
  registerAs2ContentTypes,
  type ContentTypeParserHost,
} from './inbound/inbound.controller.js';
import { ManualPackageController } from './transmissions/manual/manual.controller.js';
import { EnrollmentsController } from './enrollments/enrollments.controller.js';
import { createM6Services, type M6Services } from './services.js';
import type { M6Store } from './store/store.js';
import { SubmissionsController } from './submissions/submissions.controller.js';
import { TransmissionsController } from './transmissions/transmissions.controller.js';
import { M6_EXTRA_CONTROLLERS } from './m6-submissions.providers.js';

/** Fabrique d'un fournisseur (jetons injectés → valeur). */
export interface M6FactoryDef<T> {
  inject: string[];
  useFactory: (...deps: never[]) => T;
}

/** Paramètres de `M6SubmissionsModule.forRoot`. */
export interface M6SubmissionsModuleConfig {
  platform: M6Platform | M6FactoryDef<M6Platform>;
  store: M6Store | M6FactoryDef<M6Store>;
  /** Transport AS2 (absent : tout part en mode paquet). */
  transport?: As2Transport;
  options?: M6ModuleOptions;
  /** Contexte du système (travailleur, récepteur AS2). */
  systemContext: () => RequestContext;
  /** Services déjà assemblés (banc d'essai) ; sinon construits depuis `platform` et `store`. */
  services?: M6Services;
}

function provider<T>(token: string, def: T | M6FactoryDef<T>): Provider {
  const d = def as Partial<M6FactoryDef<T>>;
  if (typeof d.useFactory === 'function' && Array.isArray(d.inject)) {
    return { provide: token, inject: d.inject, useFactory: d.useFactory } as FactoryProvider;
  }
  return { provide: token, useValue: def };
}

const SERVICES = 'biovigil:m6:Services';

/** Expose un service de l'assemblage sous son jeton. */
function service(token: string, pick: (s: M6Services) => unknown): Provider {
  return { provide: token, inject: [SERVICES], useFactory: pick };
}

/** Module Nest de M6. */
@Module({})
export class M6SubmissionsModule implements OnModuleInit {
  constructor(
    @Optional() @Inject(HttpAdapterHost) private readonly adapterHost?: HttpAdapterHost,
  ) {}

  /** Déclare les types de contenu AS2 (corps brut) auprès de Fastify. */
  onModuleInit(): void {
    const instance = this.adapterHost?.httpAdapter?.getInstance?.() as
      | Partial<ContentTypeParserHost>
      | undefined;
    if (instance?.addContentTypeParser && instance.hasContentTypeParser) {
      registerAs2ContentTypes(instance as ContentTypeParserHost);
    }
  }

  static forRoot(config: M6SubmissionsModuleConfig): DynamicModule {
    const providers: Provider[] = [
      provider(M6_TOKENS.platform, config.platform),
      provider(M6_TOKENS.store, config.store),
      { provide: M6_TOKENS.options, useValue: config.options ?? {} },
      {
        provide: SERVICES,
        inject: [M6_TOKENS.platform, M6_TOKENS.store],
        useFactory: (platform: M6Platform, store: M6Store) =>
          config.services ??
          createM6Services({
            platform,
            store,
            ...(config.options ? { options: config.options } : {}),
            ...(config.transport ? { transport: config.transport } : {}),
            systemContext: config.systemContext,
          }),
      },
      service(M6_TOKENS.enrollments, (s) => s.enrollments),
      service(M6_TOKENS.submissions, (s) => s.submissions),
      service(M6_TOKENS.transmissions, (s) => s.transmissions),
      service(M6_TOKENS.acks, (s) => s.acks),
      service(M6_TOKENS.certificates, (s) => s.certificates),
      service(M6_TOKENS.inbound, (s) => s.inbound),
      service(M6_TOKENS.cvp, (s) => s.cvp),
      service(M6_TOKENS.packages, (s) => s.packages),
      service(M6_TOKENS.manual, (s) => s.manual),
      ...M6_EXTRA_SERVICE_TOKENS.map(([token, pick]) => service(token, pick)),
    ];
    return {
      module: M6SubmissionsModule,
      controllers: [
        SubmissionsController,
        EnrollmentsController,
        TransmissionsController,
        CertificatesController,
        InboundAs2Controller,
        ManualPackageController,
        ...M6_EXTRA_CONTROLLERS,
      ],
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}

/** Services des lots suivants exposés sous leur jeton. */
const M6_EXTRA_SERVICE_TOKENS: [string, (s: M6Services) => unknown][] = [
  [M6_TOKENS.profile, (s) => s.profile],
  [M6_TOKENS.dossiers, (s) => s.dossiers],
  [M6_TOKENS.rep, (s) => s.rep],
  [M6_TOKENS.validation, (s) => s.validation],
  [M6_TOKENS.offCesg, (s) => s.offCesg],
  [M6_TOKENS.channelConfig, (s) => s.channelConfig],
  [M6_TOKENS.outages, (s) => s.outages],
  [M6_TOKENS.reconciliation, (s) => s.reconciliation],
  [M6_TOKENS.journal, (s) => s.journal],
  [M6_TOKENS.board, (s) => s.board],
  [M6_TOKENS.dashboard, (s) => s.dashboard],
  [M6_TOKENS.repWatch, (s) => s.repWatch],
];
