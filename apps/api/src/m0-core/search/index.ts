/**
 * Recherche dans l'API (lots M0-41 et M0-44) : `PrismaSearchService` de `@biovigil/search`
 * (jeton `CORE_SERVICE_TOKENS.search`, exporté pour les modules métier) et ses endpoints
 * `GET /search`, `GET|POST /saved-searches`, `DELETE /saved-searches/{id}`. Les résultats sont
 * filtrés par l'ACL de l'autorisation sur la base.
 *
 * Réindexation des documents (`reindexDocuments`) : le dépôt indexe chaque document dans la
 * transaction qui le modifie ; la réindexation complète sert après une migration ou une
 * restauration (M0-52).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { AuthzService } from '@biovigil/contracts';
import { PrismaSearchService } from '@biovigil/search';
import type { PrismaClient } from '@prisma/client';
import {
  CORE_MODULE_OPTIONS,
  CORE_SERVICE_TOKENS,
  type CoreModuleOptions,
} from '../core.module/index.js';
import { SavedSearchesController, SearchController } from './search.controller.js';

export { SavedSearchesController, SearchController } from './search.controller.js';

/** Jeton du service de recherche. */
export const SEARCH_SERVICE = CORE_SERVICE_TOKENS.search;

/** Rapport de réindexation des documents. */
export interface DocumentReindexReport {
  documents: number;
  durationMs: number;
}

/**
 * Réindexe tous les documents (y compris supprimés logiquement : leur entrée est marquée
 * retirée) par lots, chacun dans sa transaction, avec la fonction d'indexation du dépôt.
 */
export async function reindexDocuments(
  db: PrismaClient,
  reindex: (
    tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
    id: string,
  ) => Promise<void>,
  batchSize = 200,
): Promise<DocumentReindexReport> {
  const started = Date.now();
  let cursor: string | undefined;
  let count = 0;
  for (;;) {
    const rows = await db.document.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
      take: batchSize,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    if (rows.length === 0) break;
    await db.$transaction(async (tx) => {
      for (const r of rows) await reindex(tx, r.id);
    });
    count += rows.length;
    cursor = rows[rows.length - 1]?.id;
  }
  return { documents: count, durationMs: Date.now() - started };
}

/** Module Nest de la recherche. */
@Module({})
export class SearchApiModule {
  static forRoot(): DynamicModule {
    return {
      module: SearchApiModule,
      controllers: [SearchController, SavedSearchesController],
      providers: [
        {
          provide: SEARCH_SERVICE,
          inject: [CORE_MODULE_OPTIONS, CORE_SERVICE_TOKENS.authz],
          useFactory: (core: CoreModuleOptions, authz: AuthzService) => {
            if (!core.db) throw new Error('SearchApiModule exige la base du socle');
            return new PrismaSearchService({
              db: core.db,
              authz,
              ...(core.now ? { now: core.now } : {}),
            });
          },
        },
      ],
      exports: [SEARCH_SERVICE],
    };
  }
}
