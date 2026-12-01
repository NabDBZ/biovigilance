# Changelog — @biovigil/identity

## Non publié — M0-59c (2026-11-29)

- 401 : `authenticationRequired()` lève `UNAUTHENTICATED` (contrats 0.3.0) ; `AUTHZ_SERVICE_TOKEN` = `CORE_SERVICE_TOKENS.authz`.

## Non publié — INT-D1

- `DevOidcIssuer` : option `port` (port fixe, `pnpm dev:all` : 4100) et page de choix du compte
  synthétique quand aucun profil n'est imposé (`registerProfile` + `login_hint` ; liens échappés,
  aucune saisie). Sans profil enregistré, comportement inchangé (refus `access_denied`).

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

## 0.1.0 (non publié) — M0-11 Connexion OIDC Entra ID

- Sous-chemin `@biovigil/identity/oidc` :
  - interface `IdentityProvider` ; `OidcIdentityProvider` générique (découverte, code
    d'autorisation + PKCE S256, `state`, `nonce`, client confidentiel `client_secret_post`,
    vérification du jeton par JWKS : signature, `iss`, `aud`, `exp`, `nonce`, `tid`) ;
  - adaptateur Entra ID (`createEntraIdProvider`, `entraIdProviderOptions`) : émetteur v2.0 du
    locataire, identifiant `oid`, MFA par `amr=mfa` ou contexte d'authentification (`acrs`,
    demandé par `claims`). **Configuré mais non testé contre un vrai locataire (P-05).** ;
  - `DevOidcIssuer` : émetteur OIDC conforme en processus pour le développement et les tests
    (interdit en production) ;
  - `OidcLoginService` : connexion, MFA obligatoire (REQ-M0-009), provisionnement au premier login
    en `pending_activation` sans rôle (audité, `core.user.provisioned`), refus d'un compte
    suspendu, désactivé ou expiré, session (jeton opaque haché, rotation, inactivité 15 min,
    durée absolue 12 h), déconnexion, `core.user.logged_in` ; journal `auth_events`
    (REQ-M0-013, REQ-M0-015) ;
  - préparation de M0-25 : `auth_time`, `amr`, `acrs` conservés ; `assertFreshMfa` (MFA + même
    utilisateur + `auth_time` ≤ 120 s, QO-51) ; demande `prompt=login&max_age=0` pour `reauth`.

### M0-12 Inactivité, MFA, verrouillage

- `@biovigil/identity/session` (nouvel export) :
  - `RedisSessionStore` (même contrat que `InMemorySessionStore`) : clé = empreinte du jeton
    (jamais le jeton), index par utilisateur, connexions en cours à usage unique (`GETDEL`,
    10 min) ; plusieurs instances de l'API ;
  - inactivité paramétrable `session.idle_timeout_minutes` (**15 min par défaut**, bornée à
    [1, 60] min, valeur prudente sinon ; QO-61), relue à chaque requête (`idleTimeoutFromSettings`) ;
  - verrouillage après **5 échecs en 15 min**, verrou de 15 min (`InMemoryLoginLockout`,
    `RedisLoginLockout`, fenêtre glissante) ; remise à zéro à la connexion réussie ;
  - `sessionPolicyOptions({ settings, lockout })` : MFA obligatoire (non désactivable),
    inactivité, verrouillage pour `OidcLoginService`.
- `OidcLoginService` (ajouts compatibles) : options `idleTimeout` et `lockout`
  (`LoginLockoutHook`), motif `account_locked` ; chaque échec d'un compte connu (ou de l'empreinte
  d'un identifiant inconnu) est compté ; `auth_events.detail` porte `failures` et `lockedUntil`.
- Tests : jeton sans MFA refusé (`mfa_missing`), verrouillage puis reprise, inactivité de 15 min
  et de 5 min (paramètre) avec `session_timeout`, sessions et verrouillage dans Redis.

### M0-15 Comptes de service

- `@biovigil/identity/service-accounts` (nouvel export) :
  - `ServiceAccountService` : création par un humain qui a `core.user.manage` (motif, audit
    `create`, `core.user.provisioned` avec `isServiceAccount: true`), compte = `User`
    (`is_service_account`, `oidc_subject` = identifiant du client OIDC), permissions portées par
    un rôle propre `svc_<nom>` attribué par `user_role_assignments` (historique, rapport des
    accès) ; `setPermissions` (motif, audit), `deactivate` (irréversible, attributions révoquées,
    `core.user.deactivated`) ;
  - permissions **techniques nominatives** seulement (`technicalPermissionProblem`) : permission de
    module non signante, ou lecture de M0 ; toute signature, approbation, démasquage ou gestion
    est refusée, y compris si elle est ajoutée directement en base ;
  - `ServiceTokenVerifier` + `ServiceAccountAuthenticator` : jeton d'accès `client_credentials`
    (JWKS, `iss`, `aud`, `exp`, client `azp`/`appid`/`client_id`), jeton délégué d'utilisateur
    refusé, `X-BioVigil-On-Behalf-Of` → `Actor.onBehalfOf` (utilisateur humain actif seulement) ;
    échecs journalisés dans `auth_events` (empreinte du client inconnu) ;
  - `serviceAccountCredentialsFromEnv` (`@biovigil/config`, variables `SVC_<NOM>_*`) et
    `ClientCredentialsTokenSource` : jeton en cache, **rotation des secrets** (`CLIENT_SECRET` puis
    `CLIENT_SECRET_NEXT`, relus à chaque demande, sans redémarrage), erreurs sans valeur.
- Un compte de service ne signe jamais : refus de l'autorisation (`service_accounts_never_sign`) et
  de `@biovigil/esign` (testés).
