# Changelog — @biovigil/contracts

Versionnement sémantique ; voir `.changeset/README.md`. Les changements non publiés sont dans `.changeset/*.md`.

## 0.1.0-rc.0 — M0-02 Contrats : socle (2026-11-28)

- Types et schémas Zod communs (`common.ts`) : `UUID`, `ModuleCode`, `Locale`, `IsoDate`, `IsoInstant`, `JsonValue`, `EntityRef`, `Actor`, `RequestContext`, `PageRequest`, `Page`.
- Erreurs normalisées (`errors.ts`) : `BiovigilErrorCode`, `BiovigilError` (message = code, jamais de PII), statut HTTP, corps de réponse.
- Autorisation (`authz.ts`) : rôles RBAC de base, format des permissions, catalogue des permissions M0 (matrice M0 §4.2), `AuthzService`, `PolicyDef`.
- Manifeste de module (`manifest.ts`) : `BiovigilModuleManifest`, `EntityTypeDef`, `CriticalFieldDef`, `RetentionClassDef`, widgets et navigation.
- Routes REST déclaratives (`api/route.ts`) et génération OpenAPI 3.0 (`@biovigil/contracts/openapi`, dépendance pair optionnelle `@asteasolutions/zod-to-openapi`).
