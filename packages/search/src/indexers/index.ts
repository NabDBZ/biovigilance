/**
 * Indexeurs (lot M0-44) : construction des entrées d'index sans PII et réindexation par lots.
 *
 * - {@link indexableText} : texte d'une entité JSON dont les `piiPaths` de son type sont retirés
 *   (REQ-M0-060 : aucune PII dans l'index) ;
 * - {@link entitySearchInput} : entrée d'un enregistrement de module (`EntityTypeDef.searchable`) ;
 * - {@link importItemSearchInput} : entrée d'un item d'import confirmé (texte extrait, jamais
 *   avant confirmation si des PII sont suspectées, REQ-M0-060) ;
 * - {@link Reindexer} : réindexation complète ou incrémentale d'une source, par lots, idempotente.
 *
 * @packageDocumentation
 */
import type {
  Confidentiality,
  DocLanguage,
  EntityRef,
  EntityTypeDef,
  JsonValue,
  RequestContext,
  SearchIndexInput,
  SearchService,
  UUID,
} from '@biovigil/contracts';
import { isUnderAny, leaves } from '@biovigil/security';

/** Taille maximale du texte indexé (au-delà, le texte est tronqué). */
export const MAX_INDEXED_BODY = 200_000;

/** Texte indexable d'une valeur JSON, sans les feuilles sous un chemin PII. */
export function indexableText(value: JsonValue | null | undefined, piiPaths: readonly string[]) {
  const parts: string[] = [];
  for (const [path, v] of leaves(value)) {
    if (piiPaths.length && path && isUnderAny(path, piiPaths)) continue;
    if (typeof v === 'string' && v.trim()) parts.push(v.trim());
    else if (typeof v === 'number') parts.push(String(v));
  }
  return parts.join('\n').slice(0, MAX_INDEXED_BODY);
}

/** Données d'un enregistrement de module à indexer. */
export interface EntityIndexSource {
  id: UUID;
  title: string;
  data: JsonValue;
  language?: DocLanguage;
  confidentiality: Confidentiality;
  requiredPermission: string;
  productIds?: UUID[];
  dins?: string[];
  status?: string;
  occurredAt?: Date;
}

/** Entrée d'index d'un enregistrement (refus si le type n'est pas `searchable`). */
export function entitySearchInput(
  def: Pick<EntityTypeDef, 'module' | 'type' | 'piiPaths' | 'urlPath' | 'searchable'>,
  src: EntityIndexSource,
): SearchIndexInput | undefined {
  if (!def.searchable) return undefined;
  return {
    source: { module: def.module, type: def.type, id: src.id },
    title: src.title.slice(0, 1000),
    body: src.confidentiality === 'restricted_pii' ? '' : indexableText(src.data, def.piiPaths),
    language: src.language ?? 'fr',
    confidentiality: src.confidentiality,
    requiredPermission: src.requiredPermission,
    docType: def.type,
    urlPath: def.urlPath(src.id),
    ...(src.productIds?.length ? { productIds: src.productIds } : {}),
    ...(src.dins?.length ? { dins: src.dins } : {}),
    ...(src.status ? { status: src.status } : {}),
    ...(src.occurredAt ? { occurredAt: iso(src.occurredAt) } : {}),
  };
}

/** Item d'import à indexer (lot M0-39). */
export interface ImportItemIndexSource {
  id: UUID;
  batchId: UUID;
  fileName: string;
  extractedText?: string | null;
  language?: DocLanguage | null;
  piiSuspected: boolean;
  confirmed: boolean;
  confidentiality: Confidentiality;
  productIds?: UUID[];
  dins?: string[];
  status: string;
  createdAt: Date;
}

/** Permission exigée pour trouver un item d'import. */
export const IMPORT_SEARCH_PERMISSION = 'core.import.review';

/**
 * Entrée d'index d'un item d'import : métadonnées seulement tant que l'item n'est pas confirmé
 * et qu'il porte des PII suspectées ; aucun texte pour `restricted_pii`.
 */
export function importItemSearchInput(src: ImportItemIndexSource): SearchIndexInput {
  const withText = src.confidentiality !== 'restricted_pii' && (src.confirmed || !src.piiSuspected);
  return {
    source: { module: 'm0', type: 'import_item', id: src.id },
    title: src.fileName.slice(0, 1000),
    body: withText ? (src.extractedText ?? '').slice(0, MAX_INDEXED_BODY) : '',
    language: src.language ?? 'other',
    confidentiality: src.confidentiality,
    requiredPermission: IMPORT_SEARCH_PERMISSION,
    docType: 'import_item',
    status: src.status,
    occurredAt: iso(src.createdAt),
    urlPath: `/imports/${src.batchId}?item=${src.id}`,
    ...(src.productIds?.length ? { productIds: src.productIds } : {}),
    ...(src.dins?.length ? { dins: src.dins } : {}),
  };
}

function iso(d: Date): string {
  return d.toISOString().replace('.000Z', 'Z');
}

/** Source réindexable : pages d'entrées (curseur opaque). */
export interface ReindexSource {
  name: string;
  /** Page suivante ; `entries` vides ou `next` absent : fin. */
  page(
    cursor: string | undefined,
    limit: number,
  ): Promise<{
    entries: (SearchIndexInput | { remove: EntityRef })[];
    next?: string;
  }>;
}

/** Rapport de réindexation. */
export interface ReindexReport {
  source: string;
  indexed: number;
  removed: number;
  pages: number;
  durationMs: number;
}

/** Réindexation par lots, idempotente (upserts). */
export class Reindexer {
  constructor(
    private readonly search: Pick<SearchService, 'index' | 'remove'>,
    private readonly batchSize = 500,
  ) {}

  async run(ctx: RequestContext, source: ReindexSource): Promise<ReindexReport> {
    const started = Date.now();
    let cursor: string | undefined;
    const report: ReindexReport = {
      source: source.name,
      indexed: 0,
      removed: 0,
      pages: 0,
      durationMs: 0,
    };
    for (;;) {
      const { entries, next } = await source.page(cursor, this.batchSize);
      report.pages += 1;
      for (const e of entries) {
        if ('remove' in e) {
          await this.search.remove(ctx, e.remove);
          report.removed += 1;
        } else {
          await this.search.index(ctx, e);
          report.indexed += 1;
        }
      }
      if (!next || entries.length === 0) break;
      cursor = next;
    }
    report.durationMs = Date.now() - started;
    return report;
  }
}
