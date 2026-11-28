/**
 * Module Nest autonome des fichiers (`/files`). `apps/api` l'importe dans `m0-core` :
 *
 * ```ts
 * FilesModule.forRoot({ store, resolveContext })
 * // puis RouterModule.register([{ path: 'api/v1/m0', module: FilesModule }])
 * ```
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { PrismaObjectStore } from '../object-store.js';
import { FilesController } from './files.controller.js';
import {
  FILES_CONTEXT_RESOLVER,
  FILES_OBJECT_STORE,
  type RequestContextResolver,
} from './tokens.js';

/** Options de {@link FilesModule.forRoot}. */
export interface FilesModuleOptions {
  store: PrismaObjectStore;
  resolveContext: RequestContextResolver;
}

/** Module des fichiers. */
@Module({})
export class FilesModule {
  static forRoot(options: FilesModuleOptions): DynamicModule {
    return {
      module: FilesModule,
      controllers: [FilesController],
      providers: [
        { provide: FILES_OBJECT_STORE, useValue: options.store },
        { provide: FILES_CONTEXT_RESOLVER, useValue: options.resolveContext },
      ],
      exports: [FILES_OBJECT_STORE],
    };
  }
}
