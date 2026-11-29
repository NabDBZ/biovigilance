/**
 * Endpoints `/files` dans l'API (`@biovigil/documents/storage/nest`, lot M0-18), montés sous
 * `/api/v1/m0` : téléversement (`session`), URL signée (`core.document.read`, contrôlée par le
 * contrôleur), téléchargement local par URL signée (pilote `local` seulement ; public, la
 * signature HMAC et l'expiration font foi).
 *
 * Sous Fastify, le téléversement exige `@fastify/multipart` (enregistré par
 * `createApiApplication`).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { FilesController, FilesModule } from '@biovigil/documents/storage/nest';
import type { PrismaObjectStore } from '@biovigil/documents/storage';
import { Public, RequireAccess, toServiceContext } from '@biovigil/identity/guard';

RequireAccess('session')(FilesController);
{
  const proto = FilesController.prototype as unknown as Record<string, unknown>;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'localDownload');
  if (descriptor) Public()(proto, 'localDownload', descriptor);
}

/** Préfixe des endpoints de M0. */
export const M0_API_PREFIX = 'api/v1/m0';

/** Module `/api/v1/m0/files`. */
@Module({})
export class ApiFilesModule {
  static forRoot(store: PrismaObjectStore): DynamicModule {
    return {
      module: ApiFilesModule,
      imports: [
        FilesModule.forRoot({ store, resolveContext: toServiceContext }),
        RouterModule.register([{ path: M0_API_PREFIX, module: FilesModule }]),
      ],
    };
  }
}
