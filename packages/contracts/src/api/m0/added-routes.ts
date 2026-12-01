/**
 * Endpoints ajoutés au catalogue de M0 §7.2 par les lots M0-25, M0-42 et M0-46 (et le contenu d'une version pour M0-35), hors de
 * `M0_ROUTES` (dont la concaténation reste à décider par M0, demande
 * `2026-11-28-m0-taches-referentiels-api`). L'API les sert dans son OpenAPI quand les modules
 * correspondants sont montés.
 *
 * @packageDocumentation
 */
import type { ApiRouteDef } from '../route.js';
import { M0_ESIGN_REAUTH_ROUTES } from './esign-reauth.js';
import { M0_QA_INDICATORS_ROUTES } from './qa-indicators.js';
import { M0_REFERENTIAL_ROUTES } from './referentials/routes.js';
import { M0_TASK_EXTRA_ROUTES } from './tasks.js';
import { M0_VERSION_CONTENT_ROUTES } from './version-content.js';

/** Tous les endpoints ajoutés (référentiels, tâches, réauthentification de signature). */
export const M0_ADDED_ROUTES: readonly ApiRouteDef[] = [
  ...M0_REFERENTIAL_ROUTES,
  ...M0_TASK_EXTRA_ROUTES,
  ...M0_ESIGN_REAUTH_ROUTES,
  ...M0_VERSION_CONTENT_ROUTES,
  ...M0_QA_INDICATORS_ROUTES,
];
