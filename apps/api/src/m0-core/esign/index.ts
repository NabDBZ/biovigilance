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
import {
  BiovigilError,
  type AuditService,
  type AuthzService,
  type EventBus,
  type SettingsService,
} from '@biovigil/contracts';
import type { SignatureRecords } from '@biovigil/documents/repository';
import {
  EsignDeclarationService,
  PrismaEsignService,
  type PrismaEsignServiceDeps,
  type ReauthCoordinator,
  type ReauthStampStore,
  type SignatureLifecycleHook,
} from '@biovigil/esign';
import type { PrismaClient } from '@prisma/client';
import { CORE_SERVICE_TOKENS } from '../core.module/tokens.js';
import { DOCUMENT_LIFECYCLE } from '../documents/tokens.js';
import { EsignController, EsignDeclarationController } from './esign.controller.js';
import { ESIGN_DECLARATION_SERVICE, ESIGN_REAUTH, ESIGN_SERVICE } from './tokens.js';

export * from './tokens.js';
export { ESIGN_ROUTES, reauthCompleteBodySchema } from './schemas.js';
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
  /**
   * Appelé avec le service construit (ex. pour que le dépôt documentaire lise et invalide les
   * signatures par `EsignService` plutôt que par un accès direct à la table).
   */
  onService?: (service: PrismaEsignService) => void;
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
            // Cycle de vie documentaire (M0-24) : `assertCanSign` au défi, `onSignatureApplied`
            // dans la transaction de la signature.
            { token: DOCUMENT_LIFECYCLE, optional: true },
          ],
          useFactory: (
            authz: AuthzService,
            audit: AuditService,
            events: EventBus,
            settings?: SettingsService,
            documentLifecycle?: SignatureLifecycleHook | null,
          ) => {
            const lifecycle = options.lifecycle ?? documentLifecycle ?? undefined;
            const service = new PrismaEsignService({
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
              ...(lifecycle ? { lifecycle } : {}),
              ...(options.onReauthLockout ? { onReauthLockout: options.onReauthLockout } : {}),
              ...(options.now ? { now: options.now } : {}),
            });
            options.onService?.(service);
            return service;
          },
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

/**
 * Signatures vues par le dépôt documentaire (`SignatureRecords`), déléguées à `EsignService` une
 * fois le module des signatures construit (dépendance circulaire : le service de signature
 * dépend du cycle de vie, dont le dépôt lit et invalide les signatures). Avant la liaison, tout
 * appel est refusé : aucune lecture ni invalidation directe de la table `signatures`.
 */
export function lateSignatureRecords(): SignatureRecords & {
  bind(service: SignatureRecords): void;
} {
  let target: SignatureRecords | undefined;
  const get = (): SignatureRecords => {
    if (!target) throw new BiovigilError('INVALID_STATE', 'esign.errors.service_unavailable');
    return target;
  };
  return {
    bind(service) {
      target = service;
    },
    listForTarget: (t) => get().listForTarget(t),
    invalidateForVersion: (ctx, versionId, reason) =>
      get().invalidateForVersion(ctx, versionId, reason),
  };
}
