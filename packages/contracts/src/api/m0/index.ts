/**
 * API REST de M0 : schémas Zod et catalogue des endpoints (`/api/v1/m0/...`).
 *
 * @packageDocumentation
 */
export * from './schemas.js';
export * from './routes.js';
/** Réauthentification de signature et de déclaration : endpoints ajoutés par M0-25. */
export * from './esign-reauth.js';
/** Référentiels : endpoints ajoutés par M0-42 (`m0Api.referentials`). */
export * as referentials from './referentials/index.js';
