/**
 * API REST de M0 : schémas Zod et catalogue des endpoints (`/api/v1/m0/...`).
 *
 * @packageDocumentation
 */
export * from './schemas.js';
export * from './routes.js';
/** Réauthentification de signature et de déclaration : endpoints ajoutés par M0-25. */
export * from './esign-reauth.js';
/** Tâches : endpoints ajoutés par M0-46 (`GET /tasks/today`, `POST /tasks`). */
export * from './tasks.js';
/** Contenu d'une version : endpoint ajouté pour l'éditeur (M0-35). */
export * from './version-content.js';
/** Indicateurs de l'AQ : `GET /qa-indicators` (widget `core.qa`). */
export * from './qa-indicators.js';
/**
 * Endpoints ajoutés au catalogue de M0 (référentiels, tâches, réauthentification), hors de
 * `M0_ROUTES` : à servir dans l'OpenAPI de l'API.
 */
export { M0_ADDED_ROUTES } from './added-routes.js';
/** Référentiels : endpoints ajoutés par M0-42 (`m0Api.referentials`). */
export * as referentials from './referentials/index.js';
