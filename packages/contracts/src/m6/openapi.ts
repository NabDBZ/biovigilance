/**
 * Génération du document OpenAPI de M6. Ce fichier dépend de `@asteasolutions/zod-to-openapi`
 * (via `../openapi.js`) : il n'est pas réexporté par `m6/index.ts` ; M0 pourra l'exposer dans le
 * sous-chemin `@biovigil/contracts/openapi` (demande `2026-11-28-m6-contrats`).
 *
 * @packageDocumentation
 */
import { generateOpenApiDocument, type OpenApiDocument } from '../openapi.js';
import { M6_ROUTES } from './routes.js';

/** Génère le document OpenAPI 3.0.3 de l'API REST de M6 (`/api/v1/m6`). */
export function generateM6OpenApiDocument(version: string): OpenApiDocument {
  return generateOpenApiDocument(M6_ROUTES, {
    title: 'BioVigil — API M6 (soumissions)',
    version,
    description:
      'Soumissions et échanges électroniques avec Santé Canada. Mode « paquet à télécharger » seul actif tant que la barrière du mode direct (M6 §11.1) n’est pas levée. Aucune PII dans les erreurs.',
  });
}
