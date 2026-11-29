/**
 * Lecture du contenu d'une version (demande de contrat `2026-11-29-m0-documents-ui` §1, acceptée
 * par l'arbitre M0) : `GET /document-versions/{id}/content` (`core.document.read`). Brouillon :
 * contenu TipTap en cours et `revision` (verrou optimiste de `PUT …/content`) ; à partir de
 * `in_review` : contenu figé et instantané des champs fusionnés.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { entityRefSchema, isoInstantSchema, jsonValueSchema } from '../../common.js';
import type { ApiRouteDef } from '../route.js';
import { idParamsSchema } from './schemas.js';

/** Entrée de l'instantané des champs fusionnés (`merge_snapshot`). */
export const mergeSnapshotEntrySchema = z
  .object({
    value: z.string().nullable(),
    resolvedAt: isoInstantSchema.optional(),
    sourceRef: entityRefSchema.optional(),
  })
  .strict();

/** Réponse de `GET /document-versions/{id}/content`. */
export const versionContentSchema = z
  .object({
    tiptapJson: jsonValueSchema,
    revision: z.number().int().nonnegative(),
    /** Valeurs figées des champs fusionnés (à partir de `in_review`). */
    mergeSnapshot: z.record(z.string(), mergeSnapshotEntrySchema).optional(),
  })
  .strict();
/** Contenu d'une version. */
export type VersionContent = z.infer<typeof versionContentSchema>;

/** Endpoint ajouté (OpenAPI). */
export const M0_VERSION_CONTENT_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: '/api/v1/m0/document-versions/{id}/content',
    operationId: 'getVersionContent',
    summary: "Contenu TipTap d'une version, révision et champs fusionnés figés",
    access: 'core.document.read',
    request: { params: idParamsSchema },
    responses: [{ status: 200, description: 'Succès', schema: versionContentSchema }],
    tags: ['documents'],
  },
];
