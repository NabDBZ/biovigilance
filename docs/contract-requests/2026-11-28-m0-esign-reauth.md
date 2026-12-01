# Demande de contrat — réauthentification de signature et de déclaration (M0-25)

- **Date** : 2026-11-29 (nommée selon la convention du brief, `2026-11-28-<module>-<sujet>`)
- **Demandeur** : M0 (lot M0-25, flux C)
- **Contrats visés** : `@biovigil/contracts` (`api/m0/routes.ts`, `api/m0/schemas.ts`, mineure,
  ajout seulement), `@biovigil/identity/guard` (accès `esign.by_meaning`), `core.prisma`
  (mineure, ajout seulement)
- **Modules touchés** : M0 (web E9), tous les modules qui signent (convention `EsignProof`)

## 1. Endpoints de réauthentification

### Besoin

DC-M0-ESIGN impose `esign.sign({challengeId, idToken})` avec un jeton OIDC frais. Le catalogue
`api/m0` ne décrit pas comment le navigateur obtient ce jeton : la demande d'autorisation
(`prompt=login&max_age=0`, PKCE) est préparée côté serveur par `createChallenge` (le vérificateur
PKCE et le nonce ne quittent pas le serveur), et le retour de l'IdP doit être échangé côté serveur.
`POST /me/esign-declaration` exige aussi une réauthentification préalable, sans champ pour la
prouver (`{declarationVersion}` strict).

### Implémentation provisoire (M0-25, `apps/api/src/m0-core/esign`)

| Méthode | Chemin | Accès | Entrée | Sortie |
|---|---|---|---|---|
| POST | `/esign/reauth/complete` | session | `{state, code}` | `{purpose: 'signature', challengeId, idToken}` ou `{purpose: 'declaration', reauthenticatedUntil}` |
| GET | `/esign/declaration` | session | — | `{declarationVersion, text: {fr, en}}` |
| POST | `/esign/declaration/reauth` | session | — | `{reauthUrl, expiresAt}` (201) |

Le schéma de `{state, code}` vit dans `apps/api/src/m0-core/esign/schemas.ts`.

### Proposition

Ajouter ces trois routes et leurs schémas au catalogue `api/m0` (OpenAPI, gestionnaires MSW) ; une
variable `ESIGN_REAUTH_REDIRECT_URI` (page de retour de l'application web, enregistrée auprès
d'Entra ID) dans la configuration de l'API.

## 2. Accès `esign.by_meaning`

`PermissionGuard` ne connaît pas l'accès spécial `esign.by_meaning` (`SPECIAL_ACCESS` de
`@biovigil/identity/guard`) : `@RequireAccess('esign.by_meaning')` lève une erreur. Les endpoints
utilisent `@RequireAccess('session')` (utilisateur humain) et `PrismaEsignService` contrôle la
permission de la signification avec la cible (refus par défaut). Proposition : ajouter
`esign.by_meaning` à `SPECIAL_ACCESS`, traité comme `session` par la garde.

## 3. Étape choisie au défi

`signature_challenges` n'a pas de colonne `step_id` : l'étape choisie au défi est gardée en mémoire
du processus, puis l'étape est de nouveau résolue et contrôlée sous verrou à la signature (première
étape en attente assignée à l'utilisateur). Proposition : `SignatureChallenge.stepId String?
@map("step_id") @db.Uuid` (migration d'ajout), pour plusieurs instances de l'API.

## 4. Unicité de `submitted` (INT-04)

Garantie par le service sous `pg_advisory_xact_lock` (testée en concurrence). Proposition, en
défense en profondeur : index unique partiel
`CREATE UNIQUE INDEX … ON signatures (document_version_id) WHERE meaning = 'submitted' AND invalidated_at IS NULL`
(l'unicité par entité d'un instantané demande une colonne d'entité dans `signatures` ou un
déclencheur).
