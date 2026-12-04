# Changelog — @biovigil/api

## Non publié — [IA] QO-IA-07 : mention IA hors du rapport remis (2026-12-04)

- Workflow des rapports M2 : la mention « Rédaction assistée par IA » est passée comme raison de
  signature marquée `reasonRecordOnly` ; elle reste à l'enregistrement de chaque signature et à la
  piste d'audit, et n'est plus imprimée dans le DOCX ni le PDF/A du rapport (REQ-IA-012).
- Scénario d'acceptation `@REQ-IA-012 @REQ-IA-016` : signatures humaines avec la mention, rendu
  final sans aucune trace de l'IA.

## Non publié — [IA] Intégration M0 des demandes IA L5, L6 et L7 (2026-12-04)

- `GET /api/v1/m0/me` : `flags` publie la valeur effective des seuls flags déclarés
  `clientVisible` aux manifestes (liste blanche `clientVisibleFlagKeys` ; aujourd'hui
  `m2.ai.asr_drafting.enabled`) ; flag illisible ou service absent : `false` (valeur prudente).
- `GET /api/v1/m2/ai/sources/{documentId}/file` (`aiGetSourceFile`, `m2.ai_draft.read`, flag
  `m2.ai.asr_drafting.enabled`) : PDF de la source après contrôle de son empreinte (`no-store`,
  `nosniff`), ou 303 vers `/api/v1/m3/copies/{id}/view` pour une copie M3 (filigrane et audit de
  M3) ; 404 sans PDF ; chaque lecture auditée (`export`, `kind: view`). La monographie ingérée
  conserve son PDF dans le stockage objet (si le jeton `storage` est fourni).
- Sources : `revisedOn` (monographie), `publishedOn` (avis M5 de Santé Canada, articles) et
  `bibliographic` (auteurs NLM sans affiliation, revue, date, volume, numéro, pages, lus dans
  l'article M3 ; les auteurs ne sont pas copiés dans `ai_source_document`, ils sont relus dans M3
  à chaque lecture) ; l'annexe 7 (`applyBibliography`) les utilise (`ai/sources/bibliography.ts`,
  projection commune à l'injection L4 et à la relecture L7).
- M3, connecteur PubMed : abréviation NLM de la revue (`ISOAbbreviation`, sinon `MedlineTA`),
  volume, numéro et pages (`MedlinePgn`, sinon `StartPage`-`EndPage`) analysés et enregistrés ;
  une mise à jour de notice complète ces champs sans les écraser (audit).

## Non publié — [IA] IA-01 L7 relecture, QA et barrière avant la revue (2026-12-04)

- `ai/review/` : statuts des sections IA (Brouillon IA → En relecture → Relue → QA faite) en ajout
  seulement (`ai_review_event`), séparation des tâches (QA par une autre personne que le
  relecteur), empreinte de la section figée à la relecture, liste de contrôle QA du registre
  (`m2.ai.review.qa_checklist`) avec contrôles automatiques (chiffres, « [À JUSTIFIER] »,
  citations ouvertes), journal des ouvertures de citation (`ai_citation_open`), réapplication de
  la bibliographie, aperçu des sources ; audit de chaque écriture.
- Workflow de M2 : barrière avant `in_review` (défi `authored` et `toReview`) ; mention
  « Rédaction assistée par IA : oui, modèle X, consignes Y » en raison de chaque signature et en
  métadonnée d'audit quand une exécution existe. L'IA ne signe jamais.

## Non publié — [IA] IA-01 L4 pipeline de génération (2026-12-04)

- `ai/drafting/` : sélection des passages par section (règles puis FTS `biovigil_fr|en`,
  configuration `config/drafting.config.ts` validée), paquet d'entrée (consignes versionnées
  `asr-hc-v1` FR/EN, passages numérotés, agrégats sans PII de l'instantané en liste blanche) passé
  par `OutboundGuard`, appel du `LlmProvider` configuré (FakeProvider en test), vérificateur
  déterministe (citation, citation exacte, passage du paquet, nombres, dates et doses soutenus ;
  seuil `m2.ai.*` ⇒ `manual_required`), persistance par empreintes, audit de chaque étape, tâche
  `m2.ai_draft_review`, port `DraftSink` : `DocumentDraftSink` (L5 : `applyAiDraft` puis
  `applyBibliography`, enregistrement par `DocumentRepository.updateContent` avec révision et
  audit ; injection auditée `ai_draft.injected` ou `ai_draft.sink_failed`), no-op sans dépôt.
  Compte de service sans droit documentaire général : contexte restreint à l'injection
  (`core.document.read|edit`, demandeur en `onBehalfOf`), rapport `compiled|drafting`, document
  lié au rapport, suggestions « Assistant IA » seulement (`assertAiSuggestionsOnly`).
- Routes `POST|GET /api/v1/m2/reports/{id}/ai-drafts`, `GET …/{runId}`,
  `POST …/sections/{sectionId}/regenerate` et `POST /api/v1/m2/ai-drafts/process` (service).
- `app.module.ts` : montage de `AiDraftingModule` (comme L3).

## Non publié — [IA] IA-01 L3 sources et passages (2026-12-04)

- `ai/sources/` : extraction PDF → texte par page avec lignes et décalages (`pdfjs-dist` 6.5.438,
  Apache-2.0, règle `page-text-v1`) ; découpe des monographies par titres (ancien format, format
  numéroté 1 à 16, FR/EN, repli sur la table des matières ; titres dans `config/sources.config.ts`) ;
  découpe des résumés PubMed (rubriques ou paragraphes) et des avis M5 (paragraphes) ; service
  d'ingestion idempotent par sha256, audité, derrière `m2.ai.asr_drafting.enabled` (prudent : faux) ;
  routes de lecture `GET /api/v1/m2/ai/sources/{id}/passages` et `/passages/{id}`.
- `app.module.ts` : montage de `AiSourcesModule` avec les jetons du socle.

## Non publié — IA L1 RSA au format Santé Canada (2026-12-04)

- M2 : gabarit `TPL-M2-ASR-HC` ajouté à `M2_REPORT_TEMPLATES` ; `allowedTemplates` : format
  `hc_asr` → `TPL-M2-ASR-HC`. Champs `company.*` et `product.*` (sources facultatives
  `MergeSources.company`, `.product`) ; `fillTemplate` applique `attrs.fallback` d'un champ.

## Non publié — Finitions M0 (2026-12-01)

- M0-53 `m0-core/privacy` : signaux Loi 25, avis du responsable, gouvernance des règles de conservation (`PRIVACY_INCIDENT_REGISTER`), inventaire des PII et des flux, index aveugles.
- M0-57 `m0-core/security` : en-têtes, CSRF, limites de débit, `IncidentReporter` ; non branchés (demande `2026-12-01-m0-confidentialite-montage`).
- M0-58 `privacy/go-live.ts` : garde `release.go_live_allowed` du dossier OQ.
- M6 : `M6_CUTOFF_RISK` en `offset_before`, `M6_PORTAL_PROOF` en `entity_state` (INT-FINAL).

## Non publié — INT-FINAL Intégration finale (2026-11-30)

- **Correctifs de la pile réelle** relevés par les données de démonstration :
  - M7 : `scheduleRule` fournit une note de jour 0 sans PII par défaut (`day0_evidence_required`
    bloquait toute création de déviation, de changement, de revue et d'activation de continuité) ;
  - M4 : la vue d'une plainte reste masquée si `core.pii.unmask` (motif exigé, M0 §4.1) n'est pas
    accordé, au lieu d'échouer en 403 à la création et à la lecture ;
  - M2 : consommateur `m2.document_status` (déclaré, non implémenté) : le RSA passe à `final`
    quand sa version approuvée devient `signed` (PDF/A asynchrone) ; `finalize` partagé ;
  - M6 : `M6_PORTAL_PROOF` avec preuve du jour 0 et jour 0 en heure de l'Est ;
  - M5 : preuve du jour 0 pour `M5_RSD_RENEWAL_PREP`, `M5_MONTHLY_REPORT`, `M5_REGCHANGE_COMMENT` ;
  - INT-03 D5 exécuté sur la pile réelle (`tests/acceptance/m4/d3-d5-pile-reelle`) ;
  - M7 : `M7JobsHostModule` ré-exporte le module qualité ; sans cela l'API ne démarrait pas avec
    Redis (API d'agrégats de M7 pour M8 : `DashboardsService` introuvable) ;
  - M6 : `POST /api/v1/m6/jobs/:job/run` (`M6JobsController`, compte de service ; tâches
    `fallback_check`, `reconciliation`, `rep_watch_observe`, `rep_watch_manual`) ; preuve du jour 0
    par défaut au montage (`M6_RECONCILIATION_DAILY` refusée sans elle) ; jour 0 HE de
    `M6_FALLBACK_SWITCH` ; la réception d'un accusé n'échoue plus sur `M6_CUTOFF_RISK`
    (`met_at_before_day0`, démo D2 rétablie ; demande de contrat
    `2026-12-01-int-m6-preuve-envoi-manuel`) ;
  - M0 : `GET /users` ne renvoie que les rôles RBAC du contrat (les rôles techniques `svc_*` des
    comptes de service faisaient échouer la réponse en 400, écran E15).

## Non publié — M0-21 Santé et journaux (2026-11-29)

- `m0-core/health` : `readiness` et `databaseProbe` (`GET /m0/health/ready` vérifie la base) ;
  journal Nest `PinoNestLogger` sur `@biovigil/config/telemetry` (aucune PII dans les journaux).

## Non publié — M0-36 à M0-39 Import antérieur (2026-11-29)

- `ImportsApiModule` (`m0-core/imports`) : `POST /imports`, `/imports/{id}/files` (avec
  `filenames`), `/imports/{id}/close`, `GET /import-items/{id}`, `/import-items/{id}/confirm|exclude` ;
  ajoutés `GET /imports`, `GET /imports/{id}` (demande de contrat `2026-11-29-m0-imports-ui`).
  Adaptateurs par `ApiAppOptions.importAdapters` (doublures par défaut). Types `import_batch`,
  `import_item` (nom d'origine en PII) au manifeste.
- Acceptation : `tests/acceptance/m0/import.feature` (REQ-M0-036, 038, 039, 050, 060).

## Non publié — M0-31 à M0-34 Commentaires, collaboration, comparaison, gabarits (2026-11-29)

- `CommentsApiModule` : `GET|POST /document-versions/{id}/comments`,
  `PATCH /document-versions/{id}/comments/{commentId}` (réponse dans un fil, modification par
  l'auteur, résolution du fil ; audit `document_comment`, texte en PII).
- `GET /document-versions/compare` (`DocumentCompareController`).
- `createCollabServer` (`m0-core/collab`) : Hocuspocus 4.8 auto-hébergé, authentification par
  l'authentificateur de l'API, lecture seule sans droit de modification, persistance
  `yjs_state` + instantané JSON (anti-rebond 30 s) auditée. Non monté par défaut (demande de
  contrat `2026-11-29-m0-templates-catalogue`).
- `GET /templates/catalogue`, `POST /templates/catalogue/{code}` (`TEMPLATE_CATALOGUE_ROUTES`).
- Tests : `test/collab.test.ts` (deux clients convergent, reconnexion sans perte),
  `tests/acceptance/m0/redaction.feature` (REQ-M0-017, 025, 033).

## Non publié — INT-D2 socle, compléments (2026-11-29)

- `SearchRecordService` (DC-M3-03, demandes `m3-montage-api` §1 et `m5-api-d6`) :
  `PrismaSearchRecordService` (ajout seul, audité `create` dans la transaction de l'appelant,
  lecture paginée par curseur, `core.search.use`) publié sous `CORE_SERVICE_TOKENS.searchRecords` ;
  type d'entité d'audit `m0/search_record` (conservation `PV_RECORDS_25Y`).
- `PlatformTokensModule` : `CORE_SERVICE_TOKENS.storage` et `settings` (valeurs prudentes des
  manifestes tant que le service de configuration n'est pas livré) ; tests `platform-tokens`.
- Validation des manifestes : `conditionalRoles` admis dans les permissions des modules.
- Montage de M1 et M6 (`modules/m1.ts`, `modules/m6.ts`), processeur des transmissions de M6 dans
  l'API ; démo D2 sur la pile réelle (`tests/acceptance/m1/d2-pile-reelle`).

## Non publié — M0-28/29 Paquets, garde de transfert, conservation et destruction (2026-11-29)

- `RetentionApiModule` (`m0-core/retention`, monté avec les documents) : `POST /packages`,
  `POST /legal-holds`, `/legal-holds/{id}/release`, `GET|POST /disposals`,
  `/disposals/{id}/approve|execute` ; ajoutés (`RETENTION_EXTRA_ROUTES`, demande de contrat
  `2026-11-29-m0-retention-ui`) : `GET /legal-holds`, `GET /retention/eligible`,
  `GET /retention-classes` (JSON ou CSV).
- **Correctif** : le stockage objet de la plateforme reçoit le chiffrement d'enveloppe
  (`envelopeObjectEncryption`) ; un `put` avec `encryptionScope` (DOCX ou ZIP d'un document
  `restricted_pii`) n'échoue plus en `errors.storage.encryption_unavailable`.
- Manifeste de M0 : types `legal_hold`, `disposal_request`, `package`.
- Acceptation : `tests/acceptance/m0/conservation.feature` (REQ-M0-042, 048, 058, 061).

## Non publié — M0-22 Espace inspecteur et revue de l'audit (2026-11-29)

- `InspectionApiModule` (`m0-core/inspection`, monté avec `platform` et `db`) :
  `GET|POST /inspection-sessions`, `POST /inspection-sessions/{id}/items`, `/close`
  (`core.inspection.manage`) ; inspecteurs `read_only_auditor` actifs dont la fin d'accès couvre
  la session (valeur prudente) ; écritures auditées (`inspection_session`, ajouté au manifeste de
  M0) et `core.inspection.opened|closed` dans la transaction.
- Endpoints ajoutés (`INSPECTION_EXTRA_ROUTES`, OpenAPI ; demande de contrat
  `2026-11-29-m0-inspection-ui`) : `GET /inspection-sessions/mine`, `GET /inspection-sessions/{id}`
  (gestionnaire ou inspecteur), `POST /inspection-sessions/{id}/audit-exports` (export CSV/JSONL
  remis automatiquement, session ouverte seulement), `GET /audit-review/sample` (REQ-M0-024 :
  échantillon pseudo-aléatoire reproductible à graine consignée, comptes des actions à risque).
- Acceptation : `tests/acceptance/m0/audit-inspection.feature` (REQ-M0-023, 024, 047).
- Écart : export PDF de la chronologie toujours refusé par `@biovigil/audit` (CSV et JSONL).

## Non publié — M0-41, M0-44 Recherche (2026-11-29)

- `SearchApiModule` (`m0-core/search`) : `PrismaSearchService` de `@biovigil/search` sous
  `CORE_SERVICE_TOKENS.search` (exporté), monté par défaut avec `platform` et `db`
  (`ApiAppOptions.search: false` pour le retirer). Endpoints `GET /search` (ACL, facettes,
  extraits), `GET|POST /saved-searches`, `DELETE /saved-searches/{id}` (auteur seulement).
- `reindexDocuments(db, reindex)` : réindexation complète des documents par lots (après
  migration ou restauration).
- Acceptation : `tests/acceptance/m0/recherche.feature` (REQ-M0-043 : FR/EN, DIN, < 2 s, aucun
  document inaccessible, `restricted_pii` visible du seul démasquage ; recherche partagée).

## Non publié — M0-14 Utilisateurs et rapport d'accès (2026-11-29)

- `GET /users`, `GET /users/{id}` (`core.user.manage`) : comptes, statuts, attributions de rôles
  et leur état (`pending_approval`, `active`, `revoked`, `expired`).
- `GET /access-report?format=csv` (`core.access.report`, REQ-M0-012) : liste datée des personnes
  autorisées (`listAuthorizedUsers`), CSV UTF-8 (cellules échappées, formules neutralisées),
  export audité (`export`). `format=pdf` refusé tant que le gabarit signé n'existe pas (M0-27/34).

## Non publié — M0-50 Paramètres, flags, inventaire (2026-11-29)

- `PrismaSettingsService` (contrat `SettingsService`) : paramètres (`settings`, défauts prudents,
  validation par clé ; `privacy.officer` sans défaut), flags (`feature_flags`) dont `flag()` rend
  la valeur approuvée, sinon la **valeur prudente du manifeste** (`featureFlags`), sinon celle de
  M0 ; demandes de changement à deux personnes (`config_change_requests`, audit `config_change`
  avant/après, `core.config.changed` dans la même transaction ; une seule demande ouverte par clé).
- Monté par défaut avec `platform` et `db` (`settings: false` pour le retirer) et fourni à
  `CoreModule` (`CORE_SERVICE_TOKENS.settings`) : autorisation, sessions, signatures et modules
  lisent désormais les paramètres réels.
- Endpoints `GET /settings`, `GET /feature-flags`, `GET|POST /config-changes`,
  `POST /config-changes/{id}/approve|reject`. Écart : `GET /config-changes` est ouvert aux
  approbateurs (permissions de proposition **ou** d'approbation), le catalogue indique
  `core.settings.propose`.
- `/system/info` : migrations appliquées (`_prisma_migrations`).

## Non publié — INT-D2 socle (2026-11-29, décision 2026-11-29b)

- `PlatformTokensModule` (global) : `CORE_SERVICE_TOKENS.transactions`, `clock`, `pii`
  (`EnvelopePiiCrypto`, clé `PII_BLIND_INDEX_KEY`), `deadlines`, `esign`, `documents`, et
  `CORE_HOLIDAYS_TOKEN` (jours fériés approuvés) ; ré-exporte les modules des signatures, des tâches
  et des référentiels. `PlatformServices.transactions` et `.pii`.
- `assembleApi` héberge les consommateurs d'événements des modules métier (files par module ;
  `API_EVENT_CONSUMERS=off` pour les désactiver ; `EVENTS_QUEUE_NAME`).
- M6 : `GET /api/v1/m6/acks/{id}/content` (contenu déchiffré conservé en WORM à l'ingestion,
  compte de service du module source, audit `export`) ; `submission.e2b.ack_received.ackId`.
- M1 : abonnement `m1.receipt_confirmed` (`submission.receipt.confirmed`, `met` idempotent) ;
  relecture des ACK par l'API de M6.

## Non publié — défauts de la démo D1 (2026-11-29)

- `GET /templates`, `POST /templates` (type `template` seulement) et `GET /merge-fields`
  (`TemplatesController`).
- `PrismaM0MergeSources` : adaptateur Prisma du port `M0MergeSources` ; le registre des champs
  fusionnés de M0 est branché par défaut sur la base (`documents.merge`, `false` pour le retirer) :
  la soumission en revue résout et fige les champs fusionnés sur l'API réelle.
- Audit : nom imprimé de l'acteur (`users.display_name`, acteur système nommé) au lieu d'un
  identifiant tronqué (`userDisplayNameResolver`, cache 5 min).

## Non publié — M0-59c Contrats 0.3.0 (2026-11-29)

- Jetons : `CORE_SERVICE_TOKENS` et `TASK_SERVICE` viennent de `@biovigil/contracts`.
- Erreurs : un 401 du cadriciel devient `UNAUTHENTICATED`.
- Manifestes : `validateManifest` applique le lint des contrats (`lintManifest`, flags compris) en plus des contrôles propres à l'API ; gabarit de test en `^0.3.0`.
- Test : suite de contrat `DeadlineService` sur `PrismaDeadlineService` (`test/deadlines-contract.test.ts`).

## 0.1.0 (non publié)

### INT-D1 Intégration D1

- **Écran documentaire (M0-35)** : `GET /document-versions/{id}/content` (OpenAPI), filtres des
  documents (`language`, `q`) et des échéances (`rule`, `entityType`, `entityId`), `steps[].id` ;
  CORS avec témoins pour l'application web (`API_CORS_ORIGINS`, défaut `WEB_BASE_URL` en
  développement et en test) ; retour de réauthentification par défaut
  `<WEB_BASE_URL>/fr/documents/sign/callback`.
- **Signatures (M0-25)** : `ApiAppOptions.esign` monte `EsignApiModule` sur les services de
  plateforme réels ; le service injecte le cycle de vie (`biovigil:api:DocumentLifecycle`,
  `ApiDocumentsModule` global) : `assertCanSign` au défi, `onSignatureApplied` dans la transaction
  de la signature. Le dépôt lit et invalide les signatures par `EsignService`
  (`lateSignatureRecords`) : l'accès direct provisoire `PrismaSignatureRecords` n'est plus utilisé
  quand les signatures sont montées. `ESIGN_ENTITY_TYPES` au registre des types d'audit (doublon
  `signature` du dépôt retiré). Variable `ESIGN_REAUTH_REDIRECT_URI` (défaut
  `<WEB_BASE_URL>/fr/documents/sign/callback`, page de retour de l'écran E9) ; réauthentification en attente et preuves de déclaration dans
  Redis si `REDIS_URL` est défini. Routes de réauthentification à l'OpenAPI
  (`m0Api.M0_ESIGN_REAUTH_ROUTES`).
- **Sessions (M0-12)** : politique `sessionPolicyOptions(...)` appliquée à la connexion (MFA
  obligatoire, inactivité `session.idle_timeout_minutes` de 15 min par défaut, verrouillage après
  5 échecs en 15 min) ; avec `AuthModuleOptions.redis` (`REDIS_URL` au démarrage), sessions
  `RedisSessionStore` et verrou `RedisLoginLockout` partagés entre instances, sinon en mémoire.
- **Comptes de service (M0-15)** : `ServiceAccountAuthenticator` dans le `CompositeAuthenticator`
  (session, puis jeton `client_credentials`, puis bouchon de dev), configuré par
  `SERVICE_ACCOUNT_ISSUER` et `SERVICE_ACCOUNT_AUDIENCE` (ou `AuthModuleOptions.serviceAccounts`) ;
  monté seulement avec l'audit et le bus.
- **Manifeste de M0** (`m0-core/platform/m0-manifest.ts`, `M0_MANIFEST`) : types d'entités des
  paquets du socle sans doublon (signatures, référentiels `REFERENTIAL_ENTITY_TYPES`, tâches
  `TASK_ENTITY_TYPES`, fichiers, utilisateurs, identité, documents), règles `CORE_DEADLINE_RULES`,
  événements `core.*`, types de tâches de M0 ; enregistré au démarrage et validé.
- **Référentiels et tâches (M0-42, M0-46)** : `ApiAppOptions.referentials` et `tasks` montent
  `ReferentialsModule.forRoot()` et `TasksModule.forRoot()` (audit et bus exigés) ; leurs routes
  (`m0Api.M0_ADDED_ROUTES`) sont servies dans l'OpenAPI.
- **Échéances et notifications (M0-45, M0-47)** : `ApiAppOptions.deadlines` et `notifications`
  montent `@biovigil/deadlines/nest` (sans `/holidays`, servi par les référentiels) et
  `@biovigil/notifications/nest` sur les services réels (`PrismaDeadlineService` avec les règles
  `CORE_*` du contrat et des manifestes, `PrismaNotificationService`) ; l'accès de chaque endpoint
  est déclaré par l'API (catalogue M0 §7.2). Le cycle de vie documentaire planifie et clôt les
  échéances `CORE_SIGNATURE_STEP` avec ce service.
- **`CORE_SIGNATURE_STEP`** : règle du contrat (`M0_DEADLINE_RULES`), avec la preuve
  `entity_state` ajoutée provisoirement (demande `2026-11-29-m0-signature-step-preuve`).
- **Démarrage local** : `DEV_OIDC_ISSUER_URL` (émetteur OIDC de développement, refusé en
  production et en validation) ; test de fumée `test/smoke.test.ts` (API réelle par
  `assembleApi`, base jetable, HTTP : santé, endpoint protégé, connexion OIDC, OpenAPI des
  modules D1).
- `assembleApi(env)` (`m0-core/platform/bootstrap.ts`) : assemblage de l'API à partir de
  l'environnement, partagé par `main.ts`, le démarrage local et le test de fumée.

### M0-09 Coquille API Nest

- NestJS 11 sur Fastify ; `CoreModule.forRoot` (global) : intergiciel `RequestContext`
  (corrélation, langue, horodatage UTC, acteur), `PermissionGuard` global (refus par défaut),
  filtre d'erreurs normalisé sans PII, registre des manifestes validés au démarrage.
- Bouchon OIDC de développement (`OIDC_MODE=dev-stub`), refusé en production par
  `@biovigil/config` et par le bouchon lui-même.
- `GET /api/v1/health` (public), `GET /api/v1/system/info` (`core.system.info` : versions,
  `DATA_REGION`, empreinte de configuration non secrète), OpenAPI servi en dev et en test
  (`/api/v1/openapi.json`).

### M0-13 RBAC et politiques

- `CoreModule.forRoot({ db, services })` : autorisation sur la base (`PrismaAuthzService`) avec les
  politiques des manifestes ; services transverses (audit, bus, paramètres) injectés sous
  `CORE_SERVICE_TOKENS`.
- `POST /api/v1/m0/role-assignments`, `/{id}/approve`, `/{id}/revoke` (montés seulement si l'audit
  et le bus sont fournis).
- Démarrage : alignement du catalogue des rôles hors production ; en production, écart signalé
  seulement (synchronisation auditée requise).

### M0-11 Connexion OIDC Entra ID

- `GET /api/v1/m0/auth/login`, `GET /api/v1/m0/auth/callback`, `POST /api/v1/m0/auth/logout` ;
  cookie de session `bv_session` (HttpOnly, SameSite=Strict, Secure hors dev/test), état OIDC
  `bv_oidc_state` (SameSite=Lax) ; échecs redirigés vers `/login?error=<code>`.
- `GET /api/v1/m0/me`, `PATCH /api/v1/m0/me` (langue, auditée).
- Authentification des requêtes : session OIDC, puis bouchon `dev-stub` en développement.
- Variables : `WEB_BASE_URL`, `OIDC_REDIRECT_URI`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`,
  `ENTRA_TENANT_ID`, `ENTRA_MFA_AUTH_CONTEXT`, `AUTH_EVENT_HMAC_KEY` (les trois premières
  d'Entra ID exigées en mode `entra-id`).

### M0-46 Service de tâches

- `TasksModule.forRoot({ taskTypes? })` (`src/m0-core/tasks`) : `PrismaTaskService`
  (`@biovigil/tasks`) construit avec la base, l'audit et le bus de `CoreModule` (refus de
  démarrer sans eux) ; rôles des files lus en base (`PrismaAuthzService.effectiveAccess`).
- `GET /api/v1/m0/tasks/my`, `/tasks/today` (« À faire aujourd'hui »), `/tasks/overdue`,
  `/tasks/{id}` (session) ; `POST /tasks` et `/tasks/{id}/assign` (`core.task.assign`) ;
  `POST /tasks/{id}/claim`, `/block`, `/complete`, `/cancel` (session, contrôle de la ressource
  par le service).
- Le module n'est pas encore monté par `main.ts` (audit et bus réels non assemblés au démarrage).

### M0-42 Référentiels : API

- `ReferentialsModule.forRoot()` (`src/m0-core/referentials`) : `PrismaReferentialService`
  (contrat `ReferentialService`, jeton `CORE_SERVICE_TOKENS.referentials`),
  `HolidayCalendarService`, `TransferAuthorizationService` ; base, audit et bus de `CoreModule`
  obligatoires. `REFERENTIAL_ENTITY_TYPES` (12 types `m0:*`, nom et courriel des personnes en
  PII) à déclarer dans le manifeste de M0.
- `GET/POST /api/v1/m0/referentials/{kind}`, `GET/PATCH/DELETE /referentials/{kind}/{id}` :
  produits (substances liées), teneurs, substances, organisations (NEQ à 10 chiffres),
  partenaires, personnes, autorisations ; modification partielle avec motif obligatoire ;
  suppression **logique** avec motif, refusée tant que l'élément est utilisé ; filtres
  `includeDeleted`, `role` + `asOf` (`listPersonsByRole`), `din`, `productId`,
  `organizationId`, `status` ; conditions ◐ de `core.referential.write` (`pv_head` : personnes
  PV ; `qp_rsd` : substances et personnes RSD).
- `POST /referentials/presentation/{id}/din-status` : transitions contrôlées
  (`DIN_STATUS_TRANSITIONS`), DIN exigé hors `pending` et immuable une fois attribué, date de
  commercialisation exigée pour `marketed`/`dormant`, motif ; utilisable par un compte de service
  (M5, M4) ; `core.presentation.din_status_changed` + `core.referential.updated`.
- `POST /referentials/person/{id}/designations` et `/designations/{designationId}/end` :
  désignations datées sans chevauchement (même rôle, même installation),
  `core.person.regulatory_role_changed` (`designated` / `ended`).
- `GET/POST /referentials/partner/{id}/agreements` : ententes (document de la GED existant).
- `GET/POST /holidays` (proposition par `ConfigChangeRequest`, 202), `GET /holidays/changes`,
  `POST /holidays/changes/{id}/approve|reject` : seconde personne titulaire de `qa`, jamais le
  demandeur ; `core.config.changed` à l'application. **Aucun calendrier amorcé.**
- `GET/POST /transfer-authorizations`, `POST /transfer-authorizations/{id}/end` (Loi 25,
  art. 17) : EFVP et entente distinctes et existantes, destination hors Québec, approbateur =
  auteur (`qa`, `privacy_officer` ; `pv_head` refusé), fin anticipée motivée.
- Toutes les écritures : `audit.record` dans la transaction (avant/après, motif), événements par
  l'outbox dans la même transaction ; erreurs d'unicité → `CONFLICT`, de référence →
  `VALIDATION` (sans valeur).
- Le module n'est pas encore monté par `main.ts` (audit et bus réels non assemblés au démarrage).

### M0-25 Signatures électroniques

- `EsignApiModule.forRoot({ db, reauth, … })` (`m0-core/esign`) : `POST /api/v1/m0/esign/challenges`
  (versions de document seulement : un instantané d'entité n'est jamais fourni par le navigateur),
  `POST /api/v1/m0/esign/signatures`, `GET /api/v1/m0/esign/signatures/{id}/verify`,
  `POST /api/v1/m0/me/esign-declaration` ; routes de réauthentification
  `POST /api/v1/m0/esign/reauth/complete`, `GET /api/v1/m0/esign/declaration`,
  `POST /api/v1/m0/esign/declaration/reauth` (demande de contrat
  `2026-11-28-m0-esign-reauth`). Le module exige l'audit et le bus de `CoreModule`.

### Intégration de l'audit et des fichiers (flux C)

- `createPlatformServices` (`m0-core/platform`) : piste d'audit PostgreSQL chaînée
  (`PostgresAuditService`, chiffrement des PII en enveloppe), bus à outbox (`PrismaEventBus`),
  stockage objet WORM (`PrismaObjectStore`) ; types d'entités de M0 (`M0_CORE_ENTITY_TYPES`).
- `createApiApplication({ platform })` : l'audit et le bus réels sont fournis à l'API, ce qui
  active les écritures de rôles et le provisionnement au premier login ; montage de
  `AuditApiModule` (`/api/v1/m0/audit-events`, `audit-chain/verify`, `auth-events`, accès
  `session` puis permission contrôlée par le service) et de `FilesModule`
  (`/api/v1/m0/files`, téléchargement local public par URL signée HMAC).
- `@fastify/multipart` 9.4.0 enregistré pour les téléversements.
- `main.ts` : KEK locales (`PII_LOCAL_KEKS`, `PII_LOCAL_KEK_CURRENT`, `PII_BLIND_INDEX_KEY`) et
  stockage (`STORAGE_DRIVER=local` + `STORAGE_LOCAL_*` en développement) ; en production, les
  services ne sont pas montés tant que le coffre de clés n'est pas livré (valeur prudente).

### M0-23 Dépôt documentaire

- `ApiDocumentsModule` (`m0-core/documents`) monté avec les services de plateforme :
  `POST/GET /api/v1/m0/documents`, `GET /documents/{id}`, `PUT /document-versions/{id}/content`,
  `POST /documents/{id}/versions`, `POST`/`DELETE /documents/{id}/links`.
- Types d'entités : documents, versions, étapes de signature, signatures, rendus ; référentiels de
  M0 (cibles des rattachements, en attendant M0-42).

### M0-24 Cycle de vie et plans de signatures

- `POST /api/v1/m0/document-versions/{id}/submit-for-review`, `/reject`, `/retire` et
  `/mark-submitted` (compte de service) ; `DocumentLifecycle` et `PrismaDocumentService` injectés
  (`biovigil:api:DocumentLifecycle`, `biovigil:api:DocumentService`) pour `EsignService` (M0-25).
- Option `documents` de `createApiApplication` : service d'échéances, champs fusionnés,
  signatures, crochet `onApproved`.

### M0-27 PDF/A et page de signatures

- `POST /api/v1/m0/document-versions/{id}/exports` (`docx` | `pdfa`) ; rendu final en processus
  (`InProcessRenditionQueue`) déclenché à l'approbation : PDF/A-2b + page de signatures, WORM,
  passage à `signed`.
- Option `documents.renderer` ; `main.ts` : `PDF_RENDERER`/`GOTENBERG_URL` (sans moteur, les
  versions approuvées restent `approved`).
- Test de bout en bout (supertest) : créer → réviser → approuver (signatures simulées) → PDF/A
  WORM conforme, page de signatures, export par l'inspecteur ; échec de rendu → `approved`.
