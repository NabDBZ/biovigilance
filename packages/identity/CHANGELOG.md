# Changelog — @biovigil/identity

## 0.1.0 (non publié) — M0-09 Coquille API Nest

- Sous-chemin `@biovigil/identity/guard` : décorateurs `@RequirePermission()`, `@RequireAccess()`
  (`public`, `session`, `internal`, `service_account`) et `@Public()` ; `PermissionGuard` (401 sans
  identité, 403 sans permission via `AuthzService.can`, refus par défaut d'un endpoint sans
  déclaration) ; contexte HTTP des requêtes (`attachRequestContext`, `readRequestContext`,
  `toServiceContext`), compatible Express et Fastify.
- 401 signalé par `REAUTH_REQUIRED` + `errors.auth.authentication_required` en attendant un code
  `UNAUTHENTICATED` (demande de contrat `2026-11-28-m0-codes-erreur`).
