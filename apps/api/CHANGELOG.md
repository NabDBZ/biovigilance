# Changelog — @biovigil/api

## 0.1.0 (non publié)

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
