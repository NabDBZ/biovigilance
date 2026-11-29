# Demande de contrat — M3 — Montage de l'API et compléments de contrat

- **Demandeur** : M3 (lots M3-03 à M3-16), 2026-11-29.
- **Modules impactés** : M0 (coquille `apps/api`, `CORE_SERVICE_TOKENS`, `SearchRecordService`, moteur d'échéances), M3.

## 1. Services M0 à publier dans le conteneur Nest (bloquant pour monter `/api/v1/m3`)

La fabrique `apps/api/src/modules/m3.ts` n'enregistre que le manifeste de M3 : les contrôleurs exigent des services que la coquille ne publie pas encore sous `CORE_SERVICE_TOKENS` (`deadlines`, `esign`, `tasks`, `clock`, `transactions` sont des jetons publiés mais sans fournisseur global) et la trace des recherches n'a **ni jeton ni implémentation PostgreSQL** :

- **Proposé** : jeton `CORE_SERVICE_TOKENS.searchRecords = 'biovigil:SearchRecordService'` et implémentation `PrismaSearchRecordService` (ajout seulement, audité, dans la transaction de l'appelant ; DC-M3-03 acceptée) ;
- fournisseurs globaux des jetons `deadlines`, `esign`, `tasks`, `clock`, `transactions` ;
- un point d'enregistrement pour la plateforme d'un module (M3 expose `provideM3Platform(() => M3Platform)`).

## 2. Variante de fréquence de `M3_LIT_SEARCH_CYCLE`

La règle porte 7 j (valeur par défaut, QO-22) ; la fréquence est un attribut de la stratégie (1 à 14 j, davantage avec justification signée). Même besoin que `2026-11-28-m2-variantes-echeance.md`. **En attendant** : M3 planifie la règle de 7 j avec un jour 0 décalé de `frequencyDays − 7` jours, justifié dans `day0Evidence.note` (échéance = `windowTo + frequencyDays`, scénario « Échéance du cycle de recherche »). Une forme `variants` (ou `days` par entité, borné au contrat) supprimerait ce décalage.

## 3. Routes de défi de signature

Les endpoints qui signent reçoivent `esign: EsignProof` ; le défi est créé côté serveur. `M3_ROUTES` ne déclare pas les routes de défi : M3 ajoute localement `POST /strategies/{id}/sign-challenge` et `POST /outcomes/{id}/sign-challenge` (permissions `m3.strategy.approve`, `m3.outcome.confirm`). **Proposé** : les ajouter à `M3_ROUTES` (OpenAPI).

## 4. Routes de lecture complémentaires pour les écrans

Écrans M3-15 : `GET /runs/{id}`, `GET /outcomes?substanceId&type`, `GET /local-sources`, `GET /dashboard` (synthèse des files, échéances et alertes) ; ajoutées localement (lecture seule, permissions existantes). **Proposé** : les ajouter à `M3_ROUTES`.

## 5. Moteur de filigrane PDF

Le filigrane des textes intégraux (§3.5, REQ-M3-013, REQ-M3-023) est apposé côté serveur sur chaque page. `pdf-lib` (1.17.1) est déjà une dépendance de `@biovigil/documents`, pas de `apps/api` (fichier non possédé par M3). **Proposé** : ajouter `pdf-lib` à `apps/api/package.json` (M3 livre alors `PdfLibWatermarker` derrière l'interface `M3Watermarker`), ou exposer une fonction de filigrane dans `@biovigil/documents/render/pdf`. En attendant, `RefusingWatermarker` refuse l'affichage (jamais de copie sans filigrane).

## 6. Proposition d'issue : attribution du produit

`m3OutcomeProposalSchema` (strict) ne porte ni `presumedOwnProduct` ni l'entrée de l'assistant d'attribution : par l'API, un `valid_case` est donc toujours « présumé Biomed, marque non identifiée » (valeur prudente, REQ-M3-011). **Proposé** : champ facultatif `attribution: M3AttributionInput` (le serveur calcule `presumedOwnProduct` et le critère d'exclusion par `attributeProduct`). Le service l'accepte déjà en option.

## 7. Mention « marque non identifiée » vers M1

`literatureCaseCreateBodySchema` n'a pas de champ pour la mention : M3 l'ajoute à la fin de `literatureReference.citation` (« [marque non identifiée — produit présumé Biomed] ») en plus de `presumedOwnProduct`. **Proposé** (M1) : champ `brandUnidentified: boolean` (même nom que le triage M1).

## 8. Paramètres non booléens

`SettingsService` ne lit que des indicateurs booléens (`flag`). Les paramètres de M3 `m3.qc.sample_rate` (0,1) et `m3.search.default_frequency_days` (7) sont lus à leur valeur prudente du manifeste. **Proposé** : `SettingsService.value(key)` au contrat (le simulacre expose déjà `flagValue`).

- **Décision M0** (orchestrateur, 2026-11-29) : point 1 **réglé** par `PlatformTokensModule`
  (jetons globaux, dont `searchRecords`) ; points 2 à 8 **acceptés** avec valeurs prudentes et
  livrés par le montage de M3 (`feat/m1-ecrans`) : variantes de règle (`DeadlineRuleDef.variants`,
  `ScheduleInput.variant`), routes ajoutées à `M3_ROUTES`, `pdf-lib` dans `apps/api`
  (`PdfLibWatermarker`), `attribution` facultatif, `brandUnidentified` (M1),
  `SettingsService.value(key)`.
