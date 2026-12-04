# Changelog — @biovigil/testing

Données synthétiques seulement (aucune donnée réelle de patient, de personne ou de DIN).

## Non publié — IA QO-IA-07 (2026-12-04)

- Doublure de `@biovigil/esign` : `reasonRecordOnly` conservé dans la vue et l'audit, comme le
  service réel.

## Non publié — M0-14 (2026-11-29)

- `createPlatformHandlers` : `GET /users` et `GET /access-report` (CSV synthétique).

## Non publié — M0-50 (2026-11-29)

- `InMemorySettingsService` : `rejectChange`, `listChanges`, `allSettings`, `approvedFlags`.
- `createPlatformHandlers` : `GET /settings`, `GET /feature-flags`, `GET|POST /config-changes`,
  approbation et rejet, `GET /system/info` (inventaire synthétique).

## Non publié — M0-48 (2026-11-29)

- `createPlatformHandlers` sert aussi `GET /tasks/today` (tâches échues au plus tard ce soir HE,
  nombre de retards) et `POST /tasks` (`core.task.assign`).

## Non publié — M7 (DECISIONS_2026-11-29b)

- `InMemoryDocumentService.getVersion(ctx, versionId)` (contrat `DocumentService`) en plus de la
  lecture sans contrôle `getVersion(versionId)` (surcharges).

## Non publié — gestionnaires de plateforme (2026-11-29)

- `createPlatformHandlers(biz, { context, origin, reauthRedirectUri })` (demande
  `2026-11-29-m0-documents-ui` §7) : `GET /me`, `GET /document-versions/{id}/content`,
  `GET /audit-events/entity/…`, `GET /referentials/{kind}`, soumission avec
  `CORE_SIGNATURE_STEP`, réauthentification OIDC simulée (IdP fictif `/mock-idp/authorize`,
  `POST /esign/reauth/complete`), URL de téléchargement servie en HTTP ; aides
  `submitWithSignatureDeadlines`, `closeSignatureStepDeadline`, `guardedResponse`.

## Non publié — M0-59c Contrats 0.3.0 (2026-11-29)

- Échéances : le simulacre applique `notAfter` (comme `compute` et `PrismaDeadlineService`) ; `markMet` valide la preuve par le contrat et prend `metAt` (instant de la preuve ; ni futur ni antérieur au jour 0 : `resolveMetAt` de `@biovigil/deadlines`) ; retard en minutes entamées (arrondi au-dessus, comme l'implémentation réelle).
- Suite de contrat `business` (`deadlineServiceContract`) : cas `notAfter`, `metAt` (à temps malgré un appel tardif, retard sur `metAt`, refus futur et avant le jour 0) ; échéance comparée en instant (millisecondes tolérées).
- Paramètres (INT-15) : `createInMemoryCore` enregistre les `featureFlags` des manifestes ; `flag()` rend la valeur approuvée, sinon la valeur prudente du manifeste, sinon celle de M0 ; `flagValue()` (flag non booléen), `registerFeatureFlags()`, `declaredFlags()` ; une proposition de flag doit avoir la nature de sa valeur prudente.
- `CORE_SERVICE_TOKENS` réexporté depuis `@biovigil/contracts` ; `CoreTestingModule` fournit aussi `clock`.
- Audit : forme canonique 2 (`schemaVersion`, `metadata` hachées, comme `@biovigil/audit`) ; `metadata` dans la vue.

## 0.1.0 (non publié) — jalon C1 : M0-08 Simulacres B : métier

- `createInMemoryBusiness({ core, rules, holidays, taskTypes, notificationTemplates, … })` :
  simulacres métier adossés au cœur de M0-07 (`createInMemoryCore`). Chaque écriture s'exécute
  dans une transaction simulée du cœur (jointe si `ctx.tx` est ouverte), y est auditée (chaîne
  vérifiable) et y publie ses événements `core.*` ; l'annulation retire audit, événements **et**
  état du simulacre. Types d'entités métier de M0 enregistrés (`BUSINESS_ENTITY_TYPES`).
- Documents : machine d'états des versions (M0 §3.2), concurrence optimiste, gel et hachage JCS à
  la revue, plan de signature (rôle ou personne assignés), séparation des tâches selon les flags
  `sod.author_cannot_review` / `sod.author_cannot_approve`, `approved` → `signed` avec rendu
  PDF/A factice en stockage WORM et `lockedAt`, version précédente `superseded`, `markSubmitted`
  par compte de service, retrait motivé, signatures à usage unique, gels juridiques, comparaison.
- Esign : défi à usage unique (hachage figé, URL `prompt=login`), faux IdP OIDC
  (`FakeOidcProvider`, `auth_time` contrôlable) ; refus si `auth_time` > 120 s (paramètre
  `esign.max_auth_age_seconds`), sans MFA, nonce ou identité différents, émetteur ou jeton
  expiré, défi expiré ; refus des comptes de service, des actions « pour le compte de » et des
  administrateurs (`sod.admin_cannot_sign`) ; une seule signature `submitted` valide par cible
  (INT-04) ; vérification avec la chaîne d'audit.
- Export : DOCX et PDF/A factices + SHA-256 (stockage du cœur), paquet ZIP factice avec manifeste
  et `SHA256SUMS`, chemins contrôlés, `TransferGuard` du cœur pour une destination.
- Import : fichiers du stockage, doublons (`duplicate`), confirmation (document créé), exclusion
  motivée, procès-verbal de transfert, `completeBatch` après signature du procès-verbal.
- Échéances : même calcul pur que `@biovigil/deadlines`, flags `deadlines.business_days.*` et
  `deadlines.holiday_extension.*` lus dans les paramètres ; planification idempotente, `markMet`,
  `restart` et planification par le seul module propriétaire (`forModule`, INT-03) ; dérogation
  avec signature `approved` vérifiée ; travailleur `tick()` (rappels idempotents, `missed`,
  escalade, tâche de justification de retard).
- Tâches : files par rôle, résultat obligatoire, double vérification (REQ-M0-035) auditée.
- Recherche : filtre plein texte simple (`websearch` : guillemets, `OR`, exclusion ; accents
  ignorés), ACL par permission et confidentialité, facettes, tri, recherches sauvegardées.
- Notifications : `SafeParam` seulement et types du gabarit (aucune PII), courriel désactivé par
  défaut (`notifications.email_enabled`), destinataires résolus par l'annuaire du cœur.
- MSW : `createBusinessHandlers(biz)` sert les routes `documents`, `templates`, `esign`,
  `imports`, `search`, `deadlines`, `tasks`, `notifications`, `files` et les gels juridiques de
  `packages/contracts/src/api/m0` (entrées et sorties validées par les schémas du catalogue).
- `@biovigil/testing/contract-tests/business` : une suite par service
  (`documentServiceContract`, `esignServiceContract`, `exportServiceContract`,
  `importServiceContract`, `deadlineServiceContract`, `taskServiceContract`,
  `searchServiceContract`, `notificationServiceContract`) et `describeBusinessContract`, verte sur
  les simulacres (59 tests).
- Dépendances : `@biovigil/deadlines`, `msw` 2.12.14 ; sous-chemins `./business` et
  `./contract-tests/business`.

## 0.1.0 (non publié) — M0-07 Simulacres A : plateforme

- `createInMemoryCore(options)` : services de plateforme en mémoire (`audit`, `events`, `authz`,
  `storage`, `pii`, `transferGuard`, `settings`, `referentials`), horloge factice (`FakeClock`),
  transactions simulées (`transaction(ctx, fn)`), enregistrement des manifestes
  (`registerManifest` : permissions, types d'entités, politiques ABAC), `flush()` des événements.
- Audit : ajout seulement, chaîne SHA-256 sur la forme canonique JCS (RFC 8785) du contrat,
  `prev_hash` initial à 64 zéros, `seq` croissant sous un verrou équivalent à
  `pg_advisory_xact_lock(AUDIT_CHAIN_LOCK_KEY)`, `verifyChain()` qui détecte une altération,
  motif obligatoire (`REASON_REQUIRED`), PII chiffrées en enveloppe `{$enc, kid}` avant le
  hachage et masquées (`«masqué»`) dans les vues, métadonnées sans champ PII, annulation avec la
  transaction, export d'inspection (CSV, JSON Lines ; PDF simulé).
- Événements : outbox simulée (livrable après validation, retirée à l'annulation), validation par
  les schémas des contrats (`parseEventEnvelope`), refus d'un événement non inscrit au registre
  04 §3.3 ou hors du préfixe de son émetteur, consommateurs `<module>.<usage>` déclarés au
  registre, livraison au moins une fois et idempotente (`ProcessedEvent`), reprises, lettres
  mortes, `forModule()`.
- Autorisation : catalogue `CORE_PERMISSIONS` + manifestes, refus par défaut, politiques ABAC
  restrictives, annuaire synthétique et `listAuthorizedUsers`.
- Stockage : empreinte SHA-256, WORM simulé (écrasement et suppression refusés avant
  `retainUntil`, `RETENTION_HOLD`), URL signée ≤ 300 s auditée (`export`), contrôle d'intégrité.
- PII : chiffrement factice réversible par clé de données d'entité, masquage prudent, index aveugle
  HMAC-SHA-256 normalisé (clé de test), effacement cryptographique audité (`dispose`).
- `TransferGuard` : refus des PII hors Québec sans `DataTransferAuthorization` valide (organisation,
  finalité, période) ; organisation inconnue refusée.
- Paramètres et flags : valeurs prudentes (`session.idle_timeout_minutes` 15, `auth_time` ≤ 120 s,
  `sod.*` activés, `notifications.email_enabled` désactivé, jours ouvrables et report désactivés),
  demande de changement à deux personnes (`approveChange`, audit `config_change`,
  `core.config.changed`).
- Référentiels : jeu synthétique (DIN `99xxxxxx`), écriture autorisée, validée, auditée et publiée
  (`core.referential.updated`, `core.presentation.din_status_changed`).
- `@biovigil/testing/nest` : `CoreTestingModule.forRoot()` (jetons `CORE_SERVICE_TOKENS`).
- `@biovigil/testing/contract-tests/platform` : suite de contrat réutilisable
  (`describePlatformContract(nom, fabrique)`), verte sur les simulacres (74 tests).
