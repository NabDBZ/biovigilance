/**
 * Contrats de M6 — Soumissions (`M6_soumissions.md` §5 à §8, lot M6-02) : énumérations, barrière
 * du mode direct, DTO Zod de l'API `/api/v1/m6`, erreurs typées, catalogue des routes,
 * permissions, abonnements, événements `submission.*`, règles d'échéance `M6_*` et manifeste
 * contractuel.
 *
 * Sous-chemin proposé : `@biovigil/contracts/m6` (export à ajouter par M0). La génération
 * OpenAPI (`./openapi.js`) n'est pas réexportée ici (dépendance pair optionnelle).
 *
 * @packageDocumentation
 */
export * from './enums.js';
export * from './errors.js';
export * from './schemas.js';
export * from './permissions.js';
export * from './subscriptions.js';
export * from './routes.js';
export * from './manifest.js';
export * from './flags.js';
export * from '../events/submission.js';
export * from '../deadlines/m6.js';
