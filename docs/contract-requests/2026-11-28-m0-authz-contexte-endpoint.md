# Demande de contrat — contrôle d'endpoint dans `AuthzService` et types d'entités de l'identité

- **Date** : 2026-11-28
- **Demandeur** : M0 (lot M0-13)
- **Contrat visé** : `@biovigil/contracts` (`authz.ts`, mineure, ajout seulement) ; seed de
  `@biovigil/db` (M0-04)

## Besoin

1. La garde d'un endpoint appelle `AuthzService.can(ctx, permission)` sans connaître la ressource.
   Avec les conditions ◐ de la matrice §4.2 (ex. `pv_head` n'attribue que des rôles PV), un refus
   par défaut sans ressource bloquerait l'endpoint, et une acceptation sans ressource laisserait
   passer un service qui oublie la ressource. `@biovigil/identity` distingue donc le contrôle
   d'endpoint par l'attribut `authzStage: 'endpoint'` (`ENDPOINT_CHECK`). Les politiques des
   modules (M1 à M7) doivent connaître cette convention.
2. Le manifeste de M0 doit déclarer les types d'entités `m0:user_role_assignment` et `m0:role`
   (audit des attributions, REQ-M0-011), exportés en attendant par
   `@biovigil/identity/authz` (`IDENTITY_ENTITY_TYPES`, classe de conservation provisoire
   `CORE_ACCESS_RECORDS`, à définir).
3. Le seed synthétique (`packages/db/seed/synthetic`) crée les rôles avec `permissions: []` ;
   `syncRoleCatalog()` (`@biovigil/identity/authz`) les remplit. Le seed peut l'appeler.

## Proposition

- `authz.ts` : `export const AUTHZ_STAGE_ATTRIBUTE = 'authzStage'` et
  `export const ENDPOINT_CHECK: AuthzResource` ; TSDoc de `PolicyDef.evaluate` : « au contrôle
  d'endpoint, une politique qui dépend de la ressource renvoie `true` ; le service rappelle
  `assert` avec la ressource ». `@biovigil/identity` réexportera ces constantes.
- Simulacre `InMemoryAuthzService` (`@biovigil/testing`) : même convention.

## Modules impactés

M0 (identité, simulacres), M1 à M7 (politiques ABAC de leurs manifestes).
