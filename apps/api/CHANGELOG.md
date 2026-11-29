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
