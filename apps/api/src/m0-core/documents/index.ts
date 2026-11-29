/**
 * Dépôt documentaire (lot M0-23) et cycle de vie des versions (lot M0-24) dans l'API : construits
 * sur les services de plateforme réels (audit chaîné, bus à outbox, autorisation sur la base) et
 * montés sous `/api/v1/m0`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { AuthzService, DeadlineService, UUID } from '@biovigil/contracts';
import { DocumentLifecycle, PrismaDocumentService } from '@biovigil/documents/lifecycle';
import type { MergeFieldRegistry } from '@biovigil/documents/merge';
import {
  DocumentRepository,
  PrismaSignatureRecords,
  type SignatureRecords,
} from '@biovigil/documents/repository';
import { PrismaDesignationResolver } from '@biovigil/identity/authz';
import type { PrismaClient } from '@prisma/client';
import type { PlatformServices } from '../platform/index.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentLifecycleController } from './lifecycle.controller.js';
import { DOCUMENT_LIFECYCLE, DOCUMENT_REPOSITORY, DOCUMENT_SERVICE } from './tokens.js';

export { DocumentsController } from './documents.controller.js';
export { DocumentLifecycleController } from './lifecycle.controller.js';
export * from './tokens.js';

/** Options documentaires de l'application. */
export interface DocumentsOptions {
  /** Service d'échéances (M0-45, ou simulacre) : `CORE_SIGNATURE_STEP`. */
  deadlines?: DeadlineService;
  /** Champs fusionnés (M0-30). */
  merge?: MergeFieldRegistry;
  /** Signatures (`EsignService` réel de M0-25) ; par défaut, la table `signatures`. */
  signatures?: SignatureRecords;
  /** Version approuvée : rendu PDF/A et passage à `signed` (M0-27). */
  onApproved?: (versionId: UUID) => void;
}

/** Dépendances du dépôt documentaire. */
export interface DocumentsDependencies {
  db: PrismaClient;
  authz: AuthzService;
  platform: PlatformServices;
  now?: () => Date;
  options?: DocumentsOptions;
}

/** Services documentaires de l'API. */
export interface DocumentsServices {
  repository: DocumentRepository;
  lifecycle: DocumentLifecycle;
  service: PrismaDocumentService;
}

/** Construit le dépôt documentaire. */
export function createDocumentsServices(deps: DocumentsDependencies): DocumentsServices {
  const { platform } = deps;
  const options = deps.options ?? {};
  const signatures =
    options.signatures ??
    new PrismaSignatureRecords({
      prisma: deps.db,
      audit: platform.audit,
      events: platform.events,
      ...(deps.now ? { now: deps.now } : {}),
    });
  const repository = new DocumentRepository({
    prisma: deps.db,
    audit: platform.audit,
    events: platform.events,
    authz: deps.authz,
    signatures,
    entityTypes: platform.entityTypes,
    ...(deps.now ? { now: deps.now } : {}),
  });
  const lifecycle = new DocumentLifecycle({
    repository,
    designations: new PrismaDesignationResolver(deps.db),
    ...(options.deadlines ? { deadlines: options.deadlines } : {}),
    ...(options.merge ? { merge: options.merge } : {}),
    ...(options.onApproved ? { onApproved: options.onApproved } : {}),
  });
  return { repository, lifecycle, service: new PrismaDocumentService(repository, lifecycle) };
}

/** Module Nest des documents. */
@Module({})
export class ApiDocumentsModule {
  static forRoot(services: DocumentsServices): DynamicModule {
    return {
      module: ApiDocumentsModule,
      controllers: [DocumentsController, DocumentLifecycleController],
      providers: [
        { provide: DOCUMENT_REPOSITORY, useValue: services.repository },
        { provide: DOCUMENT_LIFECYCLE, useValue: services.lifecycle },
        { provide: DOCUMENT_SERVICE, useValue: services.service },
      ],
      exports: [DOCUMENT_REPOSITORY, DOCUMENT_LIFECYCLE, DOCUMENT_SERVICE],
    };
  }
}
