# Demande de contrat — interface documentaire (M0-35)

- **Date** : 2026-11-29
- **Demandeur** : M0 (lot M0-35, écrans E5, E6, E7, E9)
- **Contrats visés** : `@biovigil/contracts` (`documents.ts`, `api/m0/routes.ts`,
  `api/m0/schemas.ts`, mineure, ajouts seulement) ; `@biovigil/testing` (gestionnaires MSW)
- **Modules touchés** : M0 (web, API documentaire M0-23/24), M7 (validation des écrans)

L'interface est livrée contre le catalogue actuel ; les écarts ci-dessous sont comblés
provisoirement par le serveur d'API simulé de `apps/web/tests/mock-api` (hors produit) et signalés
dans le code (`_lib/api-client.ts`).

## 1. Lire le contenu d'une version (bloquant pour E7 sur l'API réelle)

`VersionView` ne porte ni le contenu TipTap ni la `revision` ; seul `PUT …/content` existe.
Proposition : `GET /document-versions/{id}/content` (`core.document.read`) →
`{ tiptapJson: JsonValue, revision: number, mergeSnapshot?: Record<string, {value, resolvedAt, sourceRef?}> }`
(`mergeSnapshot` dès `in_review`, pour afficher les valeurs figées). Schéma provisoire côté web :
`versionContentSchema`.

## 2. Identifier les étapes de signature (échéance `CORE_SIGNATURE_STEP`)

Le service réel rattache l'échéance à l'entité `signature_step` (`id` de l'étape), mais
`VersionView.steps[]` n'expose pas cet identifiant : la fiche ne peut pas relier l'échéance à la
version. Proposition : `steps[].id` (UUID) et `steps[].dueAt?` ; et, sur `GET /deadlines`, les
filtres `rule` et `entityType`/`entityId`. L'interface accepte déjà les deux rattachements
(`document_version` ou `signature_step`).

## 3. Historique des versions d'un document

`DocumentView` ne donne que `currentVersion` et `effectiveVersion`. Proposition :
`GET /documents/{id}/versions` → `VersionView[]` (ou `versions: VersionSummary[]` dans la vue).

## 4. Filtres de la bibliothèque

`documentsQuerySchema` ne connaît ni la langue ni le texte, et une seule entité. Proposition :
`language`, `q` (numéro, titre) et entité répétable (produit + DIN). En attendant, la langue, la
recherche et le second rattachement sont filtrés côté client sur la page chargée (≤ 100).

## 5. Aperçu des champs fusionnés d'un brouillon

Aucune route ne résout les valeurs (`MergeFieldRegistry.resolve`). Proposition :
`POST /document-versions/{id}/merge-preview` `{ keys }` → `{ values: Record<string, string|null> }`.
L'éditeur affiche « non résolu » d'ici là.

## 6. Retour de réauthentification (rappel de `2026-11-28-m0-esign-reauth`)

L'écran E9 appelle `POST /esign/reauth/complete {state, code}` puis `POST /esign/signatures`. La page
de retour est `/{locale}/documents/sign/callback` : proposer `ESIGN_REAUTH_REDIRECT_URI` =
`<origine web>/documents/sign/callback` (la langue est rétablie par l'interface).

## 7. Gestionnaires MSW manquants dans `@biovigil/testing`

Servis aujourd'hui par `apps/web/tests/mock-api/server.ts` : `GET /me`, contenu d'une version (§1),
`GET /audit-events/entity/{module}/{type}/{id}`, `GET /referentials/{kind}`, réauthentification
simulée (§6, IdP fictif), URL de téléchargement servie en HTTP, et la planification de
`CORE_SIGNATURE_STEP` à la soumission (absente du simulacre de documents). Proposition : les
remonter dans `createBusinessHandlers` / `createInMemoryBusiness`.

## 8. Plan de classement

`classificationCode` est obligatoire à la création mais aucune route ne liste les nœuds actifs :
champ libre pour l'instant. Proposition : `GET /classification-nodes`.
