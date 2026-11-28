# Changelog — @biovigil/contracts

Versionnement sémantique ; voir `.changeset/README.md`. Les changements non publiés sont dans `.changeset/*.md`.

## Non publié — M1-01 Contrats M1 (changeset `m1-01-contrats`, mineure)

- Point d'entrée `src/m1/index.ts` (sous-chemin `@biovigil/contracts/m1`, export à ajouter dans `package.json`) : énumérations M1 (§3, §5), DTO Zod stricts de l'API `/api/v1/m1` (réception, littérature DC-M3-01/02, cas et versions C à H, triage, causalité, signatures `EsignProof`, messages E2B, suivis, doublons, RSI, MedDRA, ententes et réconciliations, API agrégée sans PII DC-M2-03, métriques, tableau de bord, exports, indicateurs), champs PII marqués (`pii()`, `collectPiiPaths`, valeur masquée par défaut).
- `M1_ROUTES` : 51 endpoints (permission, schémas, événements) ; `M1_PERMISSIONS` : 40 permissions `m1.*` (§4) ; `M1_FEATURE_FLAGS` : 13 indicateurs à valeur prudente (§6, INT-15).
- `src/events/m1/index.ts` : 28 événements `icsr.*` (`defineEvent`, `schemaVersion` 1, sans PII) ; `icsr.config.flag_changed` non déclaré (remplacé, INT-15).
- `src/deadlines/m1.ts` : 16 règles datées `M1_*` construites depuis le registre généré (`m1Rule` contrôle code, module, statut et forme), classe de conservation `M1_HC_CASE_RETENTION_25Y` (INT-10) ; `M1_HC_DOWNGRADE_STOP` traité comme action.
- `M1_MANIFEST` : permissions, 12 types d'entités, règles, événements, 17 abonnements (dont les 7 de la colonne 4 de 04 §3.3), conservation, navigation ; lint des registres vert (`test/m1`).
- Demandes : `docs/contract-requests/2026-11-28-m1-decisions-04.md` (consignation), `2026-11-28-m1-contrats.md` (export, flags du manifeste, métadonnée PII, valeurs par planification, corrections du registre).

## Non publié — M0-05 Catalogue d'événements (changeset `m0-05-catalogue-evenements`, mineure)

- `events/index.ts` : enveloppe (`EventEnvelope`, `eventEnvelopeSchema`, `parseEventEnvelope`), `EventDef`, `EventBus`, `defineEvent` (préfixe du module émetteur selon 04 §3.1, `schemaVersion` ≥ 1, charge utile objet strict).
- Contrôle « pas de PII » : `FORBIDDEN_EVENT_PAYLOAD_FIELDS`, `isForbiddenPayloadField`, `inspectEventPayloadSchema` (champs interdits, objets non stricts, types ouverts), appliqué par `defineEvent` et par le lint CI des registres.
- `events/core.ts` : les 38 événements `core.*` (M0 §8.1 = registre 04 §3.3), schémas Zod `.strict()`, `CORE_EVENTS`.

## 0.1.0 — M0-59 Contrats v0.1 : décisions d'intégration (2026-11-28) — jalon C0

Intègre les décisions de `04_registres_transverses.md` §1 :

- Énumérations communes A19 (`enums.ts`) : `SubmissionAuthority`, `SubmissionChannel`, `SubmissionStatus`, `SearchRecordSource` (17 valeurs), `RegulatoryRole` (+ `qhp`), `AuthorizationType` (CR-M5-01), `PartnerType` (+ `it_vendor`).
- Signatures : significations `acknowledged` (DC-M7-02) et `witnessed` (INT-07) ; `EsignProof = {challengeId, idToken}` (DC-M0-ESIGN) ; une seule signature `submitted` par `Submission` (INT-04).
- Échéances : formes `business_days` (jours civils tant que le flag n'est pas approuvé) et `offset_before` ; rappels `atFraction` et destinataire `oncall` (M4-00).
- `SearchRecordService` et `GET /api/v1/m0/search-records` (DC-M3-03).
- Entité commune `Submission` (`submissions.ts`) : `sourceModule`, `sourceRef`, `deadlineId`, `hcOfficialReceiptAt`, `deemedReceiptDate` (INT-02, INT-03) ; teneur : `unitsPerPack`, `substanceAmountPerUnitMg`, `baseUnit` (M4-00 c).
- Rôles `employee`, `privacy_officer`, `executive_reader` (11 rôles RBAC) et leurs permissions M0.
- Manifeste : `subscriptions` (déclaration des abonnements des deux côtés, 04 §3.2).
- Registres (`registry/`) générés depuis 04 : `RULE_CODE_REGISTRY` (§2, 167 codes sur 164 lignes), `EVENT_PREFIXES` (§3.1) et `EVENT_REGISTRY` (§3.3, 231 événements) ; contrôles `checkRegistryIntegrity`, lint CI `@biovigil/tools-contracts lint:registry`.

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
