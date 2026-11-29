/**
 * Dépôt documentaire dans l'API (lot M0-23) : construit sur les services de plateforme réels
 * (audit chaîné, bus à outbox, autorisation sur la base) et monté sous `/api/v1/m0`.
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { AuthzService } from '@biovigil/contracts';
import { DocumentRepository, PrismaSignatureRecords } from '@biovigil/documents/repository';
import type { PrismaClient } from '@prisma/client';
import type { PlatformServices } from '../platform/index.js';
import { DocumentsController } from './documents.controller.js';
import { DOCUMENT_REPOSITORY } from './tokens.js';

export { DocumentsController } from './documents.controller.js';
export * from './tokens.js';

/** Dépendances du dépôt documentaire. */
export interface DocumentsDependencies {
  db: PrismaClient;
  authz: AuthzService;
  platform: PlatformServices;
  now?: () => Date;
}

/** Services documentaires de l'API. */
export interface DocumentsServices {
  repository: DocumentRepository;
}

/** Construit le dépôt documentaire. */
export function createDocumentsServices(deps: DocumentsDependencies): DocumentsServices {
  const { platform } = deps;
  const signatures = new PrismaSignatureRecords({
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
  return { repository };
}

/** Module Nest des documents. */
@Module({})
export class ApiDocumentsModule {
  static forRoot(services: DocumentsServices): DynamicModule {
    return {
      module: ApiDocumentsModule,
      controllers: [DocumentsController],
      providers: [{ provide: DOCUMENT_REPOSITORY, useValue: services.repository }],
      exports: [DOCUMENT_REPOSITORY],
    };
  }
}
