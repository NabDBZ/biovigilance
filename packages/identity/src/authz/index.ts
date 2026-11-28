/**
 * `@biovigil/identity/authz` — RBAC sur la base (`roles`, `user_role_assignments`), politiques
 * ABAC de M0 et des modules (`PolicyRegistry`), désignations réglementaires, attributions de
 * rôles à double approbation (lot M0-13).
 *
 * @packageDocumentation
 */
export * from './attributes.js';
export * from './core-policies.js';
export * from './designations.js';
export * from './policy-registry.js';
export * from './prisma-authz.service.js';
export * from './role-assignments.js';
export * from './role-catalog.js';
