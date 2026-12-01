# Changelog — @biovigil/contracts

Versionnement sémantique ; voir `.changeset/README.md`. Les changements non publiés sont dans `.changeset/*.md`.

## Non publié

Aucun changement en attente.

## 0.3.0 — M0-59c Corrections de contrat pour la démo D2 (2026-11-29)

Publie les changesets `m0-42-referentiels-api`, `m0-45-regles-core`, `m2-contrats`, `m3-contrats`, `m5-contrats`, `m7-contrats` et les décisions de `docs/contract-requests/DECISIONS_2026-11-29.md`. Version **mineure** : ajouts compatibles (voir « Compatibilité »).

### M0-59c

- **Échéances** (INT-03, demande `2026-11-29-m0-echeances-metat`) : `DeadlineMetEvidence.metAt` (instant de la preuve : réception officielle par Santé Canada ou envoi prouvé ; ni futur, ni antérieur au jour 0 sauf `offset_before`) et `deadlineMetEvidenceSchema` ; `CORE_DEADLINE_RULES` exporté par l'index (déjà en place, testé).
- **Erreurs** : code `UNAUTHENTICATED` (401) pour une requête sans identité ; `REAUTH_REQUIRED` réservé à la réauthentification de signature.
- **Jetons d'injection** : `CORE_SERVICE_TOKENS` (`src/tokens.ts`) — `audit`, `events`, `authz`, `storage`, `pii`, `transferGuard`, `settings`, `referentials`, `documents`, `exports`, `imports`, `esign`, `deadlines`, `tasks`, `search`, `notifications`, `clock`, `transactions` ; types `CoreServiceTokenName`, `CoreServiceToken`.
- **Lint des manifestes** : `lintEventDefs`, `lintManifest`, `lintManifests` (`src/registry/lint-manifest.ts`, fonctions pures, type `LintErrors`), réexportés par `tools/contracts` et utilisés par l'API au démarrage.
- **Audit** : action `verify_chain` ; `AUDIT_SCHEMA_VERSION = 2` (forme canonique couvrant `metadata`) ; `AUDIT_CHAIN_ENTITY_TYPE` ; `AuditEventView.metadata` (schéma compris).
- **M1** (demande `2026-11-29-m1-domaine`) : `intakeValidityDescriptorsSchema` et `descriptors` facultatif de `POST /intakes/{id}/validity` (REQ-M1-006) ; `lackOfEfficacyUnusual`, `foreignExclusion`, `brandUnidentified` facultatifs de `caseTriageBodySchema` (REQ-M1-011, REQ-M1-025), type `CaseTriageBody` ; flags `m1.partner_awareness_starts_clock` (QO-16) et `m1.licensor_foreign_product_is_biomed` (QO-05), valeur prudente `true` (15 flags).
- **Manifestes** M1 à M7 : `contractsVersion: '^0.3.0'`.

### Compatibilité

Aucun retrait ni champ obligatoire ajouté. Points d'attention :

- `BiovigilErrorCode` gagne `UNAUTHENTICATED` et `AuditAction` gagne `verify_chain` : un `switch` exhaustif ou un `Record<…>` complet doit les traiter (aucun dans le dépôt hors `ERROR_HTTP_STATUS`).
- Une plage `^0.2.0` n'admet pas 0.3.0 (versions 0.x) : les manifestes hors de ce paquet doivent passer à `^0.3.0` (fait pour `apps/worker` et les gabarits de test de l'API).
- `markMet` refuse désormais un `metAt` antérieur au jour 0 (`errors.deadlines.met_at_before_day0`).

### M0-42 Référentiels (changeset `m0-42-referentiels-api`)

- `m0Api.referentials` (`src/api/m0/referentials/**`) — `M0_REFERENTIAL_ROUTES` (10 endpoints hors catalogue : suppression logique, statut du DIN, désignations datées, ententes des partenaires, demandes de jours fériés et leur approbation, fin d'une autorisation de communication hors Québec), `DIN_STATUS_TRANSITIONS` et `isDinStatusTransitionAllowed` (graphe prudent, `cancelled` terminal), `DIN_REQUIRED_STATUSES`, `dinStatusChangeBodySchema`, `referentialListQuerySchema` (`includeDeleted`, `role` + `asOf`, `din`, `productId`, `organizationId`, `status`), `referentialDeleteBodySchema`, `designationBodySchema`, `designationEndBodySchema`, `designationParamsSchema`, `partnerAgreementBodySchema`, `partnerAgreementViewSchema`, `holidayChangesQuerySchema`, `transferAuthorizationEndBodySchema`. Ajout seulement ; `M0_ROUTES` inchangé (concaténation à faire par M0, demande `2026-11-28-m0-taches-referentiels-api`).

### M0-45 Règles d'échéance de M0 (changeset `m0-45-regles-core`)

- Règles d'échéance de M0 (`src/deadlines/m0.ts`) : les 6 règles datées `CORE_*` du registre 04 §2 (lignes 5 à 10), construites par `m0Rule` depuis `RULE_CODE_REGISTRY`, `CORE_DEADLINE_RULES` et durées par défaut. Ajout compatible ; exportées par l'index.

### M2-02 Contrats de M2 (changeset `m2-contrats`)

- `m2/` (sous-chemin `./m2` à exposer par M0) : 37 énumérations du modèle M2 §5, DTO stricts de l'API (`/api/v1/m2`, aucune PII : M2 §5), 67 routes `M2_ROUTES` (§7), 43 permissions `m2.*` (§4), 9 flags `m2.*` (INT-15, valeurs prudentes), API consommées (`m2/consumed.ts` : référence au contrat M1 `GET /api/v1/m1/aggregate/cases`, DC-M2-03).
- `events/m2.ts` : les 29 événements `safety.*` du registre 04 §3.3.
- `deadlines/m2.ts` : 28 règles `M2_*` construites depuis `RULE_CODE_REGISTRY`, classe de conservation `M2_RETENTION_25Y` (INT-10), calculs `computePeriods`, `findPeriodGaps`, `validateNoGap`, `addHoursUtc`, `dueCalendarDays`, `addMonthsToDate`, `asrFinalizeDays` ; variantes non représentables dans `M2_RULE_VARIANTS` (demande `2026-11-28-m2-variantes-echeance`).
- `M2_MANIFEST` : 28 abonnements (13 de la colonne 3, 15 de la colonne 4) ; lint des registres vert.

### M3-02 Contrats de M3 (changeset `m3-contrats`)

- `m3/` (sous-chemin `./m3` à exposer par M0) : 19 énumérations (M3 §5), DTO stricts (`/api/v1/m3` ; seule PII : `correspondingAuthorContact`, marquée `pii()` et masquée en sortie), 37 routes `M3_ROUTES` (§7) dont `GET /period-summary` sans PII avec `asOf`, 26 permissions `m3.*`, 7 flags `m3.*` ; règles codées `computeLiteratureDay0` (§3.2), `attributeProduct` (§3.4), `dedupeKey`, `normalizeDoi`, `fingerprintSource` (§3.3) ; API consommées (DC-M3-01, DC-M3-02, DC-M3-03) par référence aux contrats M1 et M0.
- `events/m3.ts` : les 9 événements `literature.*`.
- `deadlines/m3.ts` : 10 règles `M3_*` depuis `RULE_CODE_REGISTRY`, classe `M3_LIT_RETENTION_25Y`, `nextWindow`, `coverageGaps`, `splitWindowIfOver`.
- `M3_MANIFEST` : 9 abonnements (6 de la colonne 3, 3 de la colonne 4) ; lint des registres vert.

### M5-02 Contrats de M5 (changeset `m5-contrats`)

- `m5/` (sous-chemin `./m5` à exposer par M0) : 28 énumérations (M5 §5.1, CR-M5-01), DTO stricts (`/api/v1/m5` ; seule PII : contacts des concédants, marqués `pii()` et masqués ; conditions financières réservées à `m5.deal.financials` ; tableau de bord et indicateurs agrégés avec `asOf`), 55 routes `M5_ROUTES` (§7), 31 permissions `m5.*` (CR-M5-03 : `executive_reader` en lecture seule), 5 flags `m5.*`.
- `events/m5/` : 35 événements (20 `homologation.*`, 15 `regwatch.*`, CR-M5-04).
- `deadlines/m5.ts` : 21 règles `M5_*` depuis `RULE_CODE_REGISTRY` (`offset_before`, `anchor` annuelle, `business_days`), gabarit `m5HcClockRule` (`M5_HC_CLOCK_<code>`), `M5_PENDING_RULES` (`M5_RSD_IMPORT_PERMIT_EXPIRY`, demande `2026-11-28-m5-formes-echeance`), `M5_RULE_VARIANTS`.
- `M5_MANIFEST` : 28 abonnements (6 de la colonne 3, 22 de la colonne 4) ; lint des registres vert.

### M7-04 Contrats de M7 (changeset `m7-contrats`)

- `m7/` (sous-chemin `./m7` à exposer par M0) : énumérations (M7 §3, §5), DTO stricts (`/api/v1/m7` ; PII : textes libres des incidents Loi 25 et noms des inspecteurs, marqués `pii()` et masqués ; tableau GVP agrégé avec `asOf`), 89 routes `M7_ROUTES` (§7 ; sessions inspecteur déléguées à M0, `/inspector/unmask` retiré), 35 permissions `m7.*` (`employee` : changement, déviation, incident, formation ; comptes de service `m7.ci.sync`, `m7.release.gate`), 3 flags `m7.*`.
- `events/m7/` : 26 événements, un fichier par préfixe (`validation`, `quality`, `training`, `inspection`, `privacy`, `continuity`).
- `deadlines/m7.ts` : 17 règles `M7_*` depuis `RULE_CODE_REGISTRY`, barrières `M7_BARRIERS`, classe `M7_INCIDENT_REGISTER_RETENTION` (5 ans), `M7_PENDING_RULES` (`M7_NEW_HIRE_TRAINING`, demande `2026-11-28-m7-formes-echeance`), `M7_RULE_VARIANTS`.
- `M7_MANIFEST` : 69 abonnements (13 de la colonne 3, 56 de la colonne 4) ; lint des registres vert.
- `tools/contracts` : `lint:registry` collecte les sous-chemins `m2`, `m3`, `m5`, `m7` et lint les manifestes réels des 7 modules métier ; le test des outils exclut les règles en attente (`M5_PENDING_RULES`, `M7_PENDING_RULES`).

## 0.2.0 — M0-59b Contrats 0.2.0 : décisions de la vague 0 (2026-11-28)

Publie les changesets `m0-05-catalogue-evenements`, `m1-01-contrats`, `m4-00-contrats`, `m6-02-contrats` et `m0-59b-contrats-0-2` (décisions de `docs/contract-requests/DECISIONS_2026-11-28.md`). Version **mineure** : ajouts compatibles (voir « Compatibilité »).

### M0-59b (changeset `m0-59b-contrats-0-2`)

- **PII** (m1-contrats §3) : `src/pii.ts` du socle — `pii()`, `isPiiSchema`, `isPiiDescription`, `collectPiiPaths`, `maskedValueSchema`, `PII_MARKER` ; `generateOpenApiDocument` pose `x-biovigil-pii: true` (`markPiiSchemas`) sur les schémas marqués. `m1/pii.ts` réexporte le socle (mêmes fonctions).
- **Flags de manifeste** (m1-contrats §2, INT-15) : `FeatureFlagDef` (`key` `<module>.<flag>`, `prudentDefault` obligatoire, `descriptionKey`, `approverRole`, `openQuestion?`, `rationale?`), `featureFlagDefSchema`, `featureFlagIssues` ; champ facultatif `BiovigilModuleManifest.featureFlags`, contrôlé par `defineManifest`. `M1_FEATURE_FLAGS` (13) migrés dans `M1_MANIFEST.featureFlags`.
- **Échéances** : `anchor.atLocalTime` (`HH:MM` HE, défaut 23:59:59 ; QO-86) ; `ScheduleInput.notAfter` (plafond par l'échéance d'origine, m1-contrats §4 AM) ; rappel `afterDay0` (décalage positif depuis le jour 0 : rappels multiples d'une même règle) ; `LOCAL_TIME_PATTERN`, `localTimeSchema`, `day0OffsetSchema` ; `DeadlineService.compute` accepte `notAfter`.
- **Registre** : statut `action` (« action (pas de calcul) ») ; `RetiredEventEntry`, `RETIRED_EVENTS`, `findRetiredEvent` (lignes barrées du §3.3) ; régénéré depuis 04 corrigé : `M6_DOSSIER_ID_WINDOW` et `M6_CERT_EXPIRY` en `offset_before`, `M1_PARTNER_RECONCILIATION` en `months`, `M1_HC_DOWNGRADE_STOP` en action, `icsr.config.flag_changed` barré, M6 retiré de 10 abonnements annoncés (230 événements en vigueur, 151 règles datées).
- **Règles des modules** : M6 sans décalage provisoire du jour 0 (jour 0 = date cible) ; `M1_PARTNER_RECONCILIATION` = 1 mois ; `M4_RSD_MONTH_END_COUNT` déclarée (1er du mois suivant 08:00 HE), `M4_PENDING_RULES` vide ; `M4_RECALL_FOLLOWUP_NONRESPONDER` avec relances à jour 0 + 5 et + 10 ; `M6_SUBSCRIPTIONS_REMOVED` (10), `M6_SUBSCRIPTIONS_REMOVAL_REQUESTED` vide ; manifestes M1, M4, M6 en `^0.2.0`.

### Compatibilité

Aucun retrait ni champ obligatoire ajouté sur un type existant. Points d'attention pour les consommateurs :

- `RuleRegistryStatus` gagne `action` et `DeadlineReminderDef` la variante `afterDay0` : un `switch` exhaustif, ou un code qui déduit `offset` de l'absence d'`atFraction`, doit traiter la nouvelle variante (le moteur `@biovigil/deadlines` le fait ; aucun autre consommateur dans le dépôt).
- `M1FeatureFlagDef` étend désormais `FeatureFlagDef` : `descriptionKey` et `approverRole` y sont obligatoires, et la référence de question ouverte passe de `rationale` à `openQuestion` (type propre à M1, construit seulement par `m1/permissions.ts`).
- Données du registre : `M1_HC_DOWNGRADE_STOP` n'est plus `active`, `icsr.config.flag_changed` sort de `EVENT_REGISTRY` (vers `RETIRED_EVENTS`), trois formes changent ; aucune règle ou événement déclaré ne dépendait de l'ancien état.
- `defineManifest` lève une erreur sur un flag invalide (seulement si `featureFlags` est renseigné).

### M6-02 Contrats de M6 (changeset `m6-02-contrats`)

- `m6/` (sous-chemin `./m6` à exposer par M0) : énumérations de M6 (paquets, transmissions, accusés, démarches, contacts…), canaux permis par autorité (jamais de courriel vers Canada Vigilance), barrière du mode direct (`M6_DIRECT_MODE_GATE_CONDITIONS`, flag `m6.direct_mode.enabled`, `M6_DEFAULT_DELIVERY_MODE = 'package'` : aucune transmission réelle tant que M6 §11.1 n'est pas levée).
- `POST /api/v1/m6/submissions` (INT-02) : `m6CreateSubmissionBodySchema` (compte de service, idempotent sur `sourceModule` + `sourceRef`, `deadlineId`, `documentVersionIds`, autorité et `channelHint` du socle, signature `submitted` de M1 pour E2B seulement, INT-04), réponse `201`/`200` (relecture) avec `deliveryMode` et `directModeGate`.
- 44 routes `M6_ROUTES` (profil, contacts, dossiers, soumissions, paquets, transmissions, accusés, canaux, certificats, démarches, pannes, rapprochement, tableau de bord), erreurs typées `M6_ERROR_REASONS` → codes du socle (`m6ErrorResponseSchema`), `generateM6OpenApiDocument` (`m6/openapi.ts`).
- `events/submission.ts` : les 25 événements `submission.*` (registre 04 §3.3), dont `submission.receipt.confirmed` avec `hcOfficialReceiptAt` obligatoire (INT-03).
- `deadlines/m6.ts` : les 11 règles `M6_*` (04 §2, lignes 133 à 143), construites depuis `RULE_CODE_REGISTRY`.
- `M6_CONTRACT_MANIFEST` : 23 permissions `m6.*`, 11 règles, 25 événements, 7 abonnements (3 déclarés + 4 de la colonne 4), 12 types de tâches ; lint des registres vert.
- Demandes de contrat : `docs/contract-requests/2026-11-28-m6-{contrats,abonnements,registres}.md`.

### M4-00 Contrats de M4 (changeset `m4-00-contrats`)

- `m4/` (sous-chemin proposé `@biovigil/contracts/m4`) : énumérations du modèle M4 §5, 44 permissions `m4.*` (matrice §4), codes d'erreur métier (§7).
- `m4/import/` : contrat d'import §11.3 — manifeste `m4-import/1.0`, nom de fichier, codes d'erreur `E_*`/`W_*`, schémas de ligne des 7 fichiers (CSV ou JSON Lines), en-têtes et colonnes PII.
- `m4/api/` : schémas des corps et vues, catalogue `M4_ROUTES` (63 endpoints du §7).
- `events/m4/` : les 40 événements `supply.*` du registre 04 §3.3 (`SUPPLY_EVENTS`, `schemaVersion` 1, sans PII).
- `deadlines/m4.ts` : 41 règles `M4_*` construites depuis le registre généré (`m4Rule`) ; `M4_RSD_MONTH_END_COUNT` en attente (QO-86, `M4_PENDING_RULES`).
- `m4/manifest.ts` : `m4Manifest` (permissions, règles, événements, 26 abonnements dont les 14 de la colonne 4 et `icsr.case.special_situation_flagged` pour INT-05).

### M1-01 Contrats M1 (changeset `m1-01-contrats`)

- Point d'entrée `src/m1/index.ts` (sous-chemin `@biovigil/contracts/m1`, export à ajouter dans `package.json`) : énumérations M1 (§3, §5), DTO Zod stricts de l'API `/api/v1/m1` (réception, littérature DC-M3-01/02, cas et versions C à H, triage, causalité, signatures `EsignProof`, messages E2B, suivis, doublons, RSI, MedDRA, ententes et réconciliations, API agrégée sans PII DC-M2-03, métriques, tableau de bord, exports, indicateurs), champs PII marqués (`pii()`, `collectPiiPaths`, valeur masquée par défaut).
- `M1_ROUTES` : 51 endpoints (permission, schémas, événements) ; `M1_PERMISSIONS` : 40 permissions `m1.*` (§4) ; `M1_FEATURE_FLAGS` : 13 indicateurs à valeur prudente (§6, INT-15).
- `src/events/m1/index.ts` : 28 événements `icsr.*` (`defineEvent`, `schemaVersion` 1, sans PII) ; `icsr.config.flag_changed` non déclaré (remplacé, INT-15).
- `src/deadlines/m1.ts` : 16 règles datées `M1_*` construites depuis le registre généré (`m1Rule` contrôle code, module, statut et forme), classe de conservation `M1_HC_CASE_RETENTION_25Y` (INT-10) ; `M1_HC_DOWNGRADE_STOP` traité comme action.
- `M1_MANIFEST` : permissions, 12 types d'entités, règles, événements, 17 abonnements (dont les 7 de la colonne 4 de 04 §3.3), conservation, navigation ; lint des registres vert (`test/m1`).
- Demandes : `docs/contract-requests/2026-11-28-m1-decisions-04.md` (consignation), `2026-11-28-m1-contrats.md` (export, flags du manifeste, métadonnée PII, valeurs par planification, corrections du registre).

### M0-05 Catalogue d'événements (changeset `m0-05-catalogue-evenements`)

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
