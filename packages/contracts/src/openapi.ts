/**
 * Génération OpenAPI 3.0 à partir des définitions de routes (`ApiRouteDef`) et des schémas Zod.
 *
 * Sous-chemin `@biovigil/contracts/openapi` : il est le seul à dépendre de
 * `@asteasolutions/zod-to-openapi` (dépendance pair optionnelle). Le point d'entrée principal du
 * paquet ne dépend que de `zod`.
 *
 * @packageDocumentation
 */
import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
  type RouteConfig,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import type { ApiRouteDef } from './api/route.js';
import { M0_ROUTES } from './api/m0/routes.js';
import { errorResponseSchema } from './errors.js';
import { PII_OPENAPI_EXTENSION, isPiiDescription } from './pii.js';

// Ajoute `.openapi()` au prototype de Zod (effet de bord limité à ce sous-chemin).
extendZodWithOpenApi(z);

/** Informations d'en-tête du document OpenAPI. */
export interface OpenApiInfo {
  title: string;
  version: string;
  description?: string;
}

/** Document OpenAPI généré. */
export type OpenApiDocument = ReturnType<OpenApiGeneratorV3['generateDocument']>;

/** Enregistre une route dans un registre OpenAPI. */
export function registerRoute(registry: OpenAPIRegistry, route: ApiRouteDef): void {
  const responses: RouteConfig['responses'] = {};
  for (const r of route.responses) {
    responses[String(r.status)] = r.schema
      ? {
          description: r.description,
          content: { [r.contentType ?? 'application/json']: { schema: r.schema } },
        }
      : r.contentType
        ? {
            description: r.description,
            content: { [r.contentType]: { schema: { type: 'string', format: 'binary' } } },
          }
        : { description: r.description };
  }
  responses.default = {
    description: 'Erreur normalisée (aucune PII)',
    content: { 'application/json': { schema: errorResponseSchema } },
  };
  const request: NonNullable<RouteConfig['request']> = {};
  if (route.request?.params) request.params = route.request.params;
  if (route.request?.query) request.query = route.request.query;
  if (route.request?.body) {
    request.body = {
      content: {
        [route.request.bodyContentType ?? 'application/json']: { schema: route.request.body },
      },
    };
  }
  registry.registerPath({
    method: route.method,
    path: route.path,
    operationId: route.operationId,
    summary: route.summary,
    tags: route.tags ?? [route.module],
    request,
    responses,
    'x-biovigil-access': route.access,
    ...(route.events && route.events.length > 0 ? { 'x-biovigil-events': route.events } : {}),
  } as RouteConfig);
}

/** Génère un document OpenAPI 3.0.3 pour un ensemble de routes. */
export function generateOpenApiDocument(
  routes: readonly ApiRouteDef[],
  info: OpenApiInfo,
): OpenApiDocument {
  const registry = new OpenAPIRegistry();
  for (const route of routes) registerRoute(registry, route);
  const generator = new OpenApiGeneratorV3(registry.definitions);
  return markPiiSchemas(generator.generateDocument({ openapi: '3.0.3', info: { ...info } }));
}

/**
 * Pose l'extension `x-biovigil-pii: true` sur chaque schéma du document dont la description porte
 * le marqueur PII (`pii()` du socle). Modifie le document en place et le renvoie.
 */
export function markPiiSchemas<T>(document: T): T {
  const seen = new Set<unknown>();
  const visit = (node: unknown): void => {
    if (typeof node !== 'object' || node === null || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (typeof obj.description === 'string' && isPiiDescription(obj.description)) {
      obj[PII_OPENAPI_EXTENSION] = true;
    }
    Object.values(obj).forEach(visit);
  };
  visit(document);
  return document;
}

/** Génère le document OpenAPI de l'API REST de M0 (`/api/v1/m0`). */
export function generateM0OpenApiDocument(version: string): OpenApiDocument {
  return generateOpenApiDocument(M0_ROUTES, {
    title: 'BioVigil — API M0 (socle)',
    version,
    description:
      'Endpoints du socle (identité, audit, documents, signatures, échéances, tâches, recherche, référentiels). Aucune PII dans les erreurs.',
  });
}

export { OpenAPIRegistry };
export { generateM6OpenApiDocument } from './m6/openapi.js';
