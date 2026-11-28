/**
 * Description déclarative d'un endpoint REST (`/api/v1/<module>/...`), indépendante de toute
 * bibliothèque : elle alimente la génération OpenAPI (sous-chemin `@biovigil/contracts/openapi`),
 * les gardes de l'API et les gestionnaires MSW des simulacres.
 *
 * @packageDocumentation
 */
import type { z } from 'zod';
import type { ModuleCode } from '../common.js';

/** Méthodes HTTP utilisées par l'API. */
export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

/**
 * Accès exigé par un endpoint : une permission (`core.document.read`), ou l'un des accès
 * spéciaux `public`, `session` (utilisateur connecté), `internal` (sondes) ou `service_account`.
 */
export type RouteAccess = string;

/** Réponse documentée d'un endpoint. */
export interface ApiResponseDef {
  status: number;
  description: string;
  /** Schéma du corps JSON ; absent pour une réponse sans corps ou un fichier. */
  schema?: z.ZodTypeAny;
  /** Type MIME si la réponse n'est pas du JSON (ex. `text/csv`). */
  contentType?: string;
}

/** Définition d'un endpoint REST. */
export interface ApiRouteDef {
  module: ModuleCode;
  method: HttpMethod;
  /** Chemin OpenAPI complet, paramètres entre accolades (ex. `/api/v1/m0/users/{id}`). */
  path: string;
  operationId: string;
  /** Résumé en français. */
  summary: string;
  access: RouteAccess;
  request?: {
    params?: z.AnyZodObject;
    query?: z.AnyZodObject;
    body?: z.ZodTypeAny;
    /** Type MIME du corps s'il n'est pas JSON (ex. `multipart/form-data`). */
    bodyContentType?: string;
  };
  responses: ApiResponseDef[];
  /** Événements publiés par l'endpoint (registre 04 §3). */
  events?: string[];
  tags?: string[];
}

/** Préfixe d'API d'un module (`/api/v1/m0`). */
export function apiBasePath(module: ModuleCode): string {
  return `/api/v1/${module}`;
}
