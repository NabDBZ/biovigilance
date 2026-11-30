/**
 * Dépôt documentaire (lot M0-23) et cycle de vie des versions (lot M0-24) dans l'API : construits
 * sur les services de plateforme réels (audit chaîné, bus à outbox, autorisation sur la base) et
 * montés sous `/api/v1/m0`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { AuthzService, DeadlineService, RequestContext, UUID } from '@biovigil/contracts';
import { SYSTEM_ACTOR_ID } from '@biovigil/events';
import { uuidv7 } from '@biovigil/security';
import { DocumentLifecycle, PrismaDocumentService } from '@biovigil/documents/lifecycle';
import type { MergeFieldRegistry } from '@biovigil/documents/merge';
import {
  InProcessRenditionQueue,
  PdfRenditionService,
  type PdfRenderer,
  type RenditionQueueOptions,
} from '@biovigil/documents/render/pdf';
import {
  DocumentRepository,
  PrismaSignatureRecords,
  type SignatureRecords,
} from '@biovigil/documents/repository';
import { PrismaDesignationResolver } from '@biovigil/identity/authz';
import type { PrismaClient } from '@prisma/client';
import type { PlatformServices } from '../platform/index.js';
import { DocumentCompareController } from './compare.controller.js';
import { TemplateCatalogueController } from './template-catalogue.controller.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentExportsController } from './exports.controller.js';
import { DocumentLifecycleController } from './lifecycle.controller.js';
import { createPrismaMergeRegistry } from './merge-sources.js';
import { TemplatesController } from './templates.controller.js';
import {
  DOCUMENT_MERGE_REGISTRY,
  DOCUMENT_LIFECYCLE,
  DOCUMENT_RENDITION_QUEUE,
  DOCUMENT_RENDITIONS,
  DOCUMENT_REPOSITORY,
  DOCUMENT_SERVICE,
} from './tokens.js';

export { DocumentsController } from './documents.controller.js';
export { DocumentExportsController } from './exports.controller.js';
export { DocumentLifecycleController } from './lifecycle.controller.js';
export { TemplatesController } from './templates.controller.js';
export { TEMPLATE_CATALOGUE_ROUTES } from './template-catalogue.controller.js';
export * from './merge-sources.js';
export * from './tokens.js';

/** Options documentaires de l'application. */
export interface DocumentsOptions {
  /** Service d'échéances (M0-45, ou simulacre) : `CORE_SIGNATURE_STEP`. */
  deadlines?: DeadlineService;
  /**
   * Champs fusionnés (M0-30). Par défaut : les fournisseurs de M0 branchés sur la base
   * (`PrismaM0MergeSources`) ; `false` : aucun registre.
   */
  merge?: MergeFieldRegistry | false;
  /** Signatures (`EsignService` réel de M0-25) ; par défaut, la table `signatures`. */
  signatures?: SignatureRecords;
  /** Version approuvée (notification supplémentaire, après la mise en file du rendu). */
  onApproved?: (versionId: UUID) => void;
  /**
   * Moteur PDF/A (M0-27) : sans moteur, une version approuvée reste `approved` (aucun rendu).
   * Développement : LibreOffice local ; production : Gotenberg.
   */
  renderer?: PdfRenderer;
  /** Options de la file de rendu en processus. */
  renditionQueue?: RenditionQueueOptions;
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
  /** Rendu final et exports (absent sans moteur PDF/A). */
  renditions?: PdfRenditionService;
  /** File de rendu en processus (absente sans moteur PDF/A). */
  queue?: InProcessRenditionQueue;
  /** Registre des champs fusionnés (absent si désactivé). */
  merge?: MergeFieldRegistry;
}

/** Contexte système du rendu (travailleur ou file en processus). */
export function renditionSystemContext(): RequestContext {
  return {
    actor: { kind: 'system', id: SYSTEM_ACTOR_ID, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: `job:document-rendition:${uuidv7()}`,
  };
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
  const merge =
    options.merge === false
      ? undefined
      : (options.merge ??
        createPrismaMergeRegistry({ db: deps.db, ...(deps.now ? { now: deps.now } : {}) }));
  const holder: { queue?: InProcessRenditionQueue } = {};
  const lifecycle = new DocumentLifecycle({
    repository,
    designations: new PrismaDesignationResolver(deps.db),
    ...(options.deadlines ? { deadlines: options.deadlines } : {}),
    ...(merge ? { merge } : {}),
    onApproved: (versionId) => {
      holder.queue?.enqueue(versionId);
      options.onApproved?.(versionId);
    },
  });
  const service = new PrismaDocumentService(repository, lifecycle);
  if (!options.renderer) return { repository, lifecycle, service, ...(merge ? { merge } : {}) };
  const renditions = new PdfRenditionService({
    repository,
    lifecycle,
    store: platform.store,
    renderer: options.renderer,
    systemContext: renditionSystemContext,
  });
  holder.queue = new InProcessRenditionQueue(() => renditions, options.renditionQueue);
  return {
    repository,
    lifecycle,
    service,
    renditions,
    queue: holder.queue,
    ...(merge ? { merge } : {}),
  };
}

/** Module Nest des documents. */
@Module({})
export class ApiDocumentsModule {
  static forRoot(services: DocumentsServices): DynamicModule {
    return {
      module: ApiDocumentsModule,
      // Global : le cycle de vie est injecté par le module des signatures (`DOCUMENT_LIFECYCLE`).
      global: true,
      controllers: [
        // Avant `DocumentsController` : `document-versions/compare` est un chemin statique.
        DocumentCompareController,
        TemplateCatalogueController,
        DocumentsController,
        DocumentLifecycleController,
        TemplatesController,
        ...(services.renditions ? [DocumentExportsController] : []),
      ],
      providers: [
        { provide: DOCUMENT_REPOSITORY, useValue: services.repository },
        { provide: DOCUMENT_LIFECYCLE, useValue: services.lifecycle },
        { provide: DOCUMENT_SERVICE, useValue: services.service },
        { provide: DOCUMENT_RENDITIONS, useValue: services.renditions ?? null },
        { provide: DOCUMENT_RENDITION_QUEUE, useValue: services.queue ?? null },
        { provide: DOCUMENT_MERGE_REGISTRY, useValue: services.merge ?? null },
      ],
      exports: [
        DOCUMENT_REPOSITORY,
        DOCUMENT_LIFECYCLE,
        DOCUMENT_SERVICE,
        DOCUMENT_RENDITIONS,
        DOCUMENT_RENDITION_QUEUE,
      ],
    };
  }
}
