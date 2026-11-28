# Changelog — @biovigil/contracts

Versionnement sémantique ; voir `.changeset/README.md`. Les changements non publiés sont dans `.changeset/*.md`.

## 0.1.0-rc.1 — M0-03 Contrats : interfaces des services (2026-11-28)

- Énumérations communes du modèle (`enums.ts`, M0 §5.2) : langues, confidentialité, référentiels, documents, signatures, conservation, échéances, tâches, notifications, imports, configuration, calendriers `CA_FED`/`QC`/`ON`.
- Interfaces et schémas Zod des services (M0 §7.1.4 à §7.1.12) : `AuditService`, `EsignService`, `DeadlineService` (+ `DeadlineRuleDef`, `HolidayProvider`, `Clock`), `DocumentService`, `ExportService`, `ImportService`, `MergeFieldProvider`, `TaskService`, `SearchService`, `NotificationService` (+ `SafeParam`), `ReferentialService`, `SettingsService`, `ObjectStore`, `PiiCrypto`, `TransferGuard`, interfaces du bus (`EventEnvelope`, `EventDef`, `EventBus`).
- Manifeste : `deadlineRules`, `events`, `mergeFieldProviders`, `notificationTemplates`, `taskTypes`.
- API REST M0 (`m0Api`) : schémas des entrées et sorties et catalogue `M0_ROUTES` (M0 §7.2) ; `generateM0OpenApiDocument()` dans `@biovigil/contracts/openapi`.

## 0.1.0-rc.0 — M0-02 Contrats : socle (2026-11-28)

- Types et schémas Zod communs (`common.ts`) : `UUID`, `ModuleCode`, `Locale`, `IsoDate`, `IsoInstant`, `JsonValue`, `EntityRef`, `Actor`, `RequestContext`, `PageRequest`, `Page`.
- Erreurs normalisées (`errors.ts`) : `BiovigilErrorCode`, `BiovigilError` (message = code, jamais de PII), statut HTTP, corps de réponse.
- Autorisation (`authz.ts`) : rôles RBAC de base, format des permissions, catalogue des permissions M0 (matrice M0 §4.2), `AuthzService`, `PolicyDef`.
- Manifeste de module (`manifest.ts`) : `BiovigilModuleManifest`, `EntityTypeDef`, `CriticalFieldDef`, `RetentionClassDef`, widgets et navigation.
- Routes REST déclaratives (`api/route.ts`) et génération OpenAPI 3.0 (`@biovigil/contracts/openapi`, dépendance pair optionnelle `@asteasolutions/zod-to-openapi`).
