# Changelog — @biovigil/identity

## 0.1.0 (non publié) — M0-09 Coquille API Nest

- Sous-chemin `@biovigil/identity/guard` : décorateurs `@RequirePermission()`, `@RequireAccess()`
  (`public`, `session`, `internal`, `service_account`) et `@Public()` ; `PermissionGuard` (401 sans
  identité, 403 sans permission via `AuthzService.can`, refus par défaut d'un endpoint sans
  déclaration) ; contexte HTTP des requêtes (`attachRequestContext`, `readRequestContext`,
  `toServiceContext`), compatible Express et Fastify.
- 401 signalé par `REAUTH_REQUIRED` + `errors.auth.authentication_required` en attendant un code
  `UNAUTHENTICATED` (demande de contrat `2026-11-28-m0-codes-erreur`).

## 0.1.0 (non publié) — M0-13 RBAC et politiques

- Sous-chemin `@biovigil/identity/authz` :
  - `PrismaAuthzService` (`AuthzService`) : RBAC sur `roles` et `user_role_assignments` (validité,
    révocation, approbation des rôles privilégiés, compte actif, inspecteur à durée limitée, rôle de
    base `employee` automatique), portée par module ou par produit, conditions ◐ de la matrice
    §4.2 (`ROLE_CONDITIONS`), politiques transversales (`sod.*` activés par défaut : l'admin
    système et les comptes de service ne signent pas, l'auteur ne révise ni n'approuve sa version,
    le demandeur n'approuve pas sa demande, motif de démasquage obligatoire) puis politiques des
    manifestes (`PolicyRegistry`), qui ne peuvent que restreindre ; `resolveActor`,
    `listAuthorizedUsers` (REQ-M0-012).
  - Contrôle en deux temps : la garde passe `ENDPOINT_CHECK` ; le service contrôle ensuite la
    ressource (une ressource absente refuse toute condition ◐).
  - `RoleAssignmentService` : demande, double approbation, révocation, auditées et publiées
    (`core.user.role_requested` / `role_granted` / `role_revoked`) ; pas d'auto-attribution, admin
    système sans rôle métier (`sod.admin_separated_from_business`), inspecteur ≤ 30 jours,
    attestation de formation si `rbac.require_training_attestation` (REQ-M0-008, 011, 016).
  - Désignations réglementaires : `PrismaDesignationResolver`, `designationPolicy()` (ex. `qhp`
    avec repli sur des rôles tant qu'aucune désignation n'existe).
  - `syncRoleCatalog()` : aligne la table `roles` sur le catalogue (M0 + manifestes) et rapporte
    chaque écart (crochet `onChange` pour l'audit).
- `PermissionGuard` : passe `ENDPOINT_CHECK` à `AuthzService.can`.
