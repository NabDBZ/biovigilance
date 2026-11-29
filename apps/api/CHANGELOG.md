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

### M0-25 Signatures électroniques

- `EsignApiModule.forRoot({ db, reauth, … })` (`m0-core/esign`) : `POST /api/v1/m0/esign/challenges`
  (versions de document seulement : un instantané d'entité n'est jamais fourni par le navigateur),
  `POST /api/v1/m0/esign/signatures`, `GET /api/v1/m0/esign/signatures/{id}/verify`,
  `POST /api/v1/m0/me/esign-declaration` ; routes de réauthentification
  `POST /api/v1/m0/esign/reauth/complete`, `GET /api/v1/m0/esign/declaration`,
  `POST /api/v1/m0/esign/declaration/reauth` (demande de contrat
  `2026-11-28-m0-esign-reauth`). Le module exige l'audit et le bus de `CoreModule`.
