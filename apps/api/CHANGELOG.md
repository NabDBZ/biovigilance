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
