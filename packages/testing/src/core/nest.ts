/**
 * `CoreTestingModule` : module Nest global qui injecte les simulacres de plateforme sous les
 * jetons de M0 (`CORE_SERVICE_TOKENS`). Sous-chemin `@biovigil/testing/nest` (dépendance pair
 * `@nestjs/common`).
 *
 * ```ts
 * const core = createInMemoryCore();
 * Test.createTestingModule({ imports: [CoreTestingModule.forRoot({ core }), MyModule] });
 * ```
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule, type Provider } from '@nestjs/common';
import { createInMemoryCore, type InMemoryCore, type InMemoryCoreOptions } from './create-core.js';
import { CORE_SERVICE_TOKENS, IN_MEMORY_CORE_TOKEN } from './tokens.js';

/** Options de `CoreTestingModule.forRoot`. */
export interface CoreTestingModuleOptions extends InMemoryCoreOptions {
  /** Cœur déjà créé (sinon `createInMemoryCore(options)`). */
  core?: InMemoryCore;
}

/** Fournisseurs Nest des simulacres d'un cœur en mémoire. */
export function coreTestingProviders(core: InMemoryCore): Provider[] {
  return [
    { provide: IN_MEMORY_CORE_TOKEN, useValue: core },
    { provide: CORE_SERVICE_TOKENS.audit, useValue: core.audit },
    { provide: CORE_SERVICE_TOKENS.events, useValue: core.events },
    { provide: CORE_SERVICE_TOKENS.authz, useValue: core.authz },
    { provide: CORE_SERVICE_TOKENS.storage, useValue: core.storage },
    { provide: CORE_SERVICE_TOKENS.pii, useValue: core.pii },
    { provide: CORE_SERVICE_TOKENS.transferGuard, useValue: core.transferGuard },
    { provide: CORE_SERVICE_TOKENS.settings, useValue: core.settings },
    { provide: CORE_SERVICE_TOKENS.referentials, useValue: core.referentials },
    { provide: CORE_SERVICE_TOKENS.clock, useValue: core.clock },
  ];
}

/** Module Nest de test des services de plateforme. */
@Module({})
export class CoreTestingModule {
  /** Module global exportant les simulacres sous les jetons de M0. */
  static forRoot(options: CoreTestingModuleOptions = {}): DynamicModule {
    const { core: given, ...rest } = options;
    const core = given ?? createInMemoryCore(rest);
    const providers = coreTestingProviders(core);
    return {
      module: CoreTestingModule,
      global: true,
      providers,
      exports: providers.map((p) => (p as { provide: string }).provide),
    };
  }
}

export { CORE_SERVICE_TOKENS, IN_MEMORY_CORE_TOKEN };
