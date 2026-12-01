/**
 * Indicateurs de l'assurance qualité sans source de lecture propre (écran E2, widget `core.qa`) :
 * `GET /qa-indicators` agrège la dernière vérification de la chaîne d'audit (action `verify_chain`
 * de la piste), le dernier test de restauration (M0-52) et les items d'import en attente de
 * revue (M0-39). Hors de `M0_ROUTES` : ajouté à `M0_ADDED_ROUTES`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { isoInstantSchema } from '../../common.js';
import type { ApiRouteDef } from '../route.js';

const BASE = '/api/v1/m0';

/** Résultat daté d'un contrôle ; `null` dans la réponse si le contrôle n'a jamais eu lieu. */
export const qaCheckResultSchema = z.object({ at: isoInstantSchema, ok: z.boolean() }).strict();
/** Résultat daté d'un contrôle. */
export type QaCheckResult = z.infer<typeof qaCheckResultSchema>;

/** Réponse de `GET /qa-indicators`. */
export const qaIndicatorsSchema = z
  .object({
    lastChainVerification: qaCheckResultSchema.nullable(),
    lastRestoreTest: qaCheckResultSchema.nullable(),
    pendingImportItems: z.number().int().min(0),
  })
  .strict();
/** Réponse de `GET /qa-indicators`. */
export type QaIndicators = z.infer<typeof qaIndicatorsSchema>;

/** Endpoint des indicateurs de l'AQ (permission `core.audit.read`, comme la piste dont il dérive). */
export const M0_QA_INDICATORS_ROUTES: readonly ApiRouteDef[] = [
  {
    module: 'm0',
    method: 'get',
    path: `${BASE}/qa-indicators`,
    operationId: 'getQaIndicators',
    summary:
      "Indicateurs de l'AQ : dernière vérification de la chaîne d'audit, dernier test de restauration, items d'import en attente",
    access: 'core.audit.read',
    responses: [{ status: 200, description: 'Succès', schema: qaIndicatorsSchema }],
    tags: ['audit'],
  },
];
