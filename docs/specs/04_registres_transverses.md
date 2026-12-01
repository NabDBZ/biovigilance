# 04 — Registres transverses de BioVigil

> Version 0.1 — 28 novembre 2026. Rédigé par l'architecte intégrateur à partir des 8 specs de modules. **Ces registres font foi** : en cas d'écart avec une spec de module, appliquer le registre et ouvrir une demande de contrat pour corriger la spec. Ils sont transcrits en code par le lot M0-59 (`packages/contracts/src/registry/**`) et vérifiés en CI (lint des préfixes, unicité des `RULE_CODE`, événements consommés publiés par un émetteur unique).

Sommaire : §1 décisions de contrat · §2 règles d'échéance · §3 événements · §4 index des REQ · §5 rôles et matrice globale · §6 corrections d'intégration.

---

## 1. Décisions sur les demandes de contrat

Légende : **A** = acceptée ; **AM** = acceptée avec modification ; **R** = refusée. « Appliquée dans » = fichiers modifiés le 2026-11-28. Le lot M0-59 publie l'ensemble dans `@biovigil/contracts@0.1.0` (jalon C0) ; chaque demandeur consigne la décision dans `docs/contract-requests/2026-11-28-<module>-<sujet>.md` (lots M1-01, M2-02, M3-02, M4-00, M5-02, M6-02, M7-04).

### 1.1 Demandes adressées à M0 (socle)

| ID | Demandeur | Objet | Décision | Raison | Appliquée dans |
|---|---|---|---|---|---|
| DC-M0-ESIGN (M0 §7.1.5, Q-16) | M0 | Remplacer `esign.sign({documentVersionId, meaning, password\|mfa})` par `createChallenge` + `sign({challengeId, idToken})` (jeton OIDC frais) | **A** | BioVigil est en SSO (Entra ID) et ne détient aucun mot de passe ; la réauthentification `prompt=login` + MFA avec `auth_time` ≤ 120 s est la seule preuve d'identité vérifiable. Ajout du type `EsignProof` et de la convention « défi créé par le module, instantané calculé côté serveur » | `01_architecture.md` §2 et §5 ; `CLAUDE.md` §2 ; M0 §7.1.5 ; entrées `{password\|mfa}`, `{mfa}`, `esignToken`, `signatureChallengeId` de M1, M2, M3, M4, M5, M6 |
| A1-A18 (M0 §5.3) | M0 | Écarts du schéma `core.prisma` par rapport à l'ancien `02` (tables au lieu de tableaux, gestion documentaire, audit, échéances, services) | **A** | Intégrité référentielle, historique, ALCOA+ ; aucun module ne dépend des anciens tableaux | `02_modele_donnees_commun.md` (réécrit, v0.2) ; `01_architecture.md` §3 (paquets `identity`, `security`, `tasks`, `search`, `notifications`, `i18n`, `testing`) |
| DC-M2-01 | M2 | `Submission.authority` + `HC_MHPD` (+ `HC_OSIP` pour les PGR, à confirmer) | **AM** : `HC_MHPD` acceptée ; `HC_OSIP` refusée | La direction destinataire suffit (`HC_MHPD` pour RSA, RSSP, avis, mesures étrangères, PGR) ; le bureau de réception CESG est porté par le XML REP (M6). Question ouverte QO-SC-12 sur l'adressage des PGR | M0 §5.2 (`SubmissionAuthority`) ; `02` ; M2 §3.1, §14 |
| DC-M2-02 | M2 | Moteur d'échéances : `unit: hours \| calendar_days \| business_days \| months` + `fixedDueAt` | **AM** | Union discriminée de M0 conservée (`kind`) ; ajout de `business_days` et `offset_before` ; `fixedDueAt` = forme `explicit` existante. **Jours ouvrables comptés en jours civils tant que le flag de la règle n'est pas approuvé** (valeur la plus prudente, `CLAUDE.md` §7) | M0 §6.1, §7.1.6 ; `01` §5 ; `CLAUDE.md` §2 ; M2 §6 |
| DC-M2-04 | M2 | Qualification PSQ (`qhp`) sur `Person` ou `User` | **AM** | Désignation `RegulatoryRole = qhp` dans `PersonRegulatoryRole` (historisée, datée), pas un rôle RBAC ; repli `m2.qhpRoles` | M0 §5.2 ; `02` ; M0 §4.2 ; M2 §14 |
| DC-M3-03 | M3 | Service d'écriture de `SearchRecord` | **A** | `SearchRecordService.create/list` (ajout seulement, audité, dans la transaction de l'exécution) ; `SearchRecord.source_module` et `detail_ref` ajoutés ; endpoint de lecture `/api/v1/m0/search-records` | M0 §5.2, §7.1.12, §7.2 ; M3 §7 |
| M4-00 (a) | M4 | Unités `hours`, `business_days`, `months` et décalages négatifs (« au moins N avant ») | **A** | Forme `offset_before` (date cible = jour 0 ; si l'échéance est déjà passée à la planification : `dueAt = maintenant` + escalade immédiate) | M0 §6.1, §7.1.6 ; M4 §6 |
| M4-00 (b) | M4 | Rappels par heures, en pourcentage du délai, et listes d'astreinte | **A** | `reminders[].atFraction` (0,5 ; 0,75) et `Recipient = { oncall: <clé de paramètre> }` | M0 §6.1, §7.1.6 |
| M4-00 (c) | M4 | Champs de format du DIN : `units_per_pack`, `substance_amount_per_unit_mg`, `base_unit` | **A** | Nécessaires à la conversion en mg du rapport mensuel RSD (RSD art. 85) | M0 §5.2 (`ProductPresentation`) ; `02` |
| M4-00 (d) | M4 | `Submission.authority` pour le site des pénuries | **A** | Valeur `HC_SHORTAGES` (commune avec DC-M6-01) | M0 §5.2 ; `02` |
| M4-00 (e) | M4 | Relations inverses Prisma dans `core.prisma` | **R** (remplacée par une règle) | Elles obligeraient M0 à modifier `core.prisma` à chaque lot de module (conflits de migration). Règle commune : colonne `…_id` + clé étrangère SQL dans la migration du module ; réexamen en v1 | `01` §3 ; `02` ; `CLAUDE.md` §3 ; M4 §5 |
| M4-00 (f) | M4 | Noms d'événements à aligner avec M1, M2, M5, M6 | **A** | Registre §3 ; préfixe de M4 : `supply` | §3 ; M4 §8 |
| CR-M5-01 | M5 | `RegulatoryAuthorization.type` + `del_amendment`, `pcpa_tpf`, `inesss_evaluation`, `market_notification`, `right_to_sell`, `small_business_status` | **A** | Types de premier niveau utiles aux autres modules (droit de vendre, statut PME) ; le détail reste dans `M5AuthorizationDetail.subtype` | M0 §5.2 ; `02` ; M5 §5.2 |
| CR-M5-02 | M5 | `SearchRecord.source` + 11 valeurs | **A** | Énumération `SearchRecordSource` (17 valeurs, dont `foreign_authority` pour M2) | M0 §5.2 ; `02` ; M2 §3.5 ; M5 §5.2 |
| CR-M5-03 | M5 | Rôle `executive_reader` | **A** | Lecture seule des tableaux de bord agrégés sans PII et des rapports approuvés ; aucune écriture, signature, démasquage ni accès à l'audit | `01` §6 ; M0 §4.2 ; M5 §4 ; §5 ci-dessous |
| CR-M5-04 | M5 | Règles d'échéance et événements M5 dans `packages/contracts` | **A** | Processus normal ; codes inscrits au §2, événements au §3 ; préfixe `veille` renommé `regwatch` (code en anglais, `CLAUDE.md` §3) | M5 §6, §8 |
| DC-M6-01 | M6 | `Submission` : `channel` + `CESG_USP`, `CESG_API`, `CVP_AS2`, `physical_media` ; `authority` + `HC_MHPD`, `HC_SHORTAGES` ; énumération `status` ; `hc_official_receipt_at`, `deemed_receipt_date` | **AM** | Acceptée ; `CESG_WEBTRADER` retiré (remplacé par l'USP de la FDA) ; ajout de `source_module`, `source_ref`, `deadline_id` (idempotence et preuve d'échéance, INT-02/03) | M0 §5.2 ; `02` ; M6 §5 |
| DC-M6-02 | M6 | Aligner les noms des événements amont | **A** | Registre §3 ; les demandes de soumission passent par l'API (INT-02), pas par des événements | M6 §8 |
| DC-M6-03 | M6 | Composant AS2 annexe (ex. OpenAS2) | **AM** | Composant libre, auto-hébergé dans la région du `01` §8, derrière `As2Transport` ; choix final consigné par le lot M6-13 après essai contre le simulateur ; inscrit à l'inventaire M0 et à l'évaluation des fournisseurs M7 | `01` §2 ; M6 §11.2 |
| DC-M7-01 | M7 | Rôle `privacy_officer` | **A** | Loi 25 art. 3.1 (délégation écrite possible) ; rôle privilégié (double approbation) | `01` §6 ; M0 §4.2 ; M7 §3.4, §4 |
| DC-M7-02 | M7 | Signification `acknowledged` (attestation de formation) | **A** | Une attestation « lu et compris » n'est ni une revue ni une approbation ; ajout aussi de `witnessed` (INT-07) | M0 §5.2 ; `01` §5 ; `02` ; M7 §5.2, §14 |
| DC-M7-03 | M7 | Plusieurs fichiers Prisma par module | **A** | `prismaSchemaFolder` ; fichiers préfixés par le module (`m7_*.prisma`, `m4/`, `m1-icsr.prisma`) | `01` §2-3 ; `CLAUDE.md` §3 ; M7 §5 |
| DC-M7-04 | M7 | `Partner.partner_type` + `it_vendor` | **A** | Fournisseurs TI (hébergeur, Microsoft, télécopie) suivis comme partenaires (ententes, REQ-M0-007) | M0 §5.2 ; `02` |
| DC-M7-05 | M7 | `Submission.authority` + `CAI` | **A** | Avis d'incident de confidentialité à la Commission d'accès à l'information transmis et prouvés par M6 | M0 §5.2 ; `02` ; M7 §11 |
| DC-M7-06 | M7 | Événement `audit.chain.verification_failed` | **A** (déjà existant) | M0 publie `core.audit.chain_verification_failed` ; nom aligné | M7 §8 |
| DC-M8-01 (`2026-11-28-m8-prefixe-stats`) | M8 | Préfixe `stats`, règle `M8_EXEC_MONTHLY_REPORT`, 7 événements `stats.*`, permissions `m8.*`, navigation | **A** (2026-11-29) | Spec M8 construite sur la v0.1 proposée (produit fini demandé par Biomed) ; validation de Biomed attendue ; code de module `m8` ajouté (`MODULE_CODES`, énumération `ModuleCode`) | §2 (ligne 168), §3.1, §3.3 ; M8 §6, §8 |
| DC-M8-02 (`2026-11-28-m8-api-agregats`) | M8 → M0, M2 à M7 | API d'agrégats sans PII, `asOf` reproductible | **AM** (2026-11-29) | Permission technique **par module source** (`core.aggregate.read`, `m2.aggregate.read` … `m7.aggregate.read`, comme `m1.aggregate.read`) au lieu de `stats.aggregate.read` ; contrat commun `aggregateResponseSchema` (`@biovigil/contracts/m8`) | M8 §7 ; routes `/api/v1/m<n>/aggregate/*` |

### 1.2 Demandes adressées à un autre module

| ID | Demandeur → destinataire | Objet | Décision | Raison | Appliquée dans |
|---|---|---|---|---|---|
| DC-M2-03 | M2 → M1 | API agrégée des cas, sans PII, reproductible (`asOf`) | **A** | `GET /api/v1/m1/aggregate/cases` (permission `m1.aggregate.read` du compte de service M2) ; résultat figé par les versions verrouillées à `asOf` ; lot M1-32 porté à 2 j | M1 §7, §14 ; M2 §7 |
| DC-M3-01 | M3 → M1 | `POST /api/v1/m1/cases/from-literature` (création d'un cas depuis la littérature) | **AM** | M1 garde son processus : intake `literature` valide (jour 0 imposé par M3, `day0At` = 00:00 HE), contrôle de doublons, puis cas ; réponse `{intakeId, caseId?, status}` ; idempotent sur `m3OutcomeId` ; seul chemin (l'événement `literature.article.icsr_candidate_identified` est abandonné, INT-06) ; nouveau lot M1-38 | M1 §7, §8, §14 ; M3 §3.1, §7, §11 |
| DC-M3-02 | M3 → M1 | `GET /api/v1/m1/cases/search?pmid&doi` | **A** | Recherche sans PII (`literaturePatientIndex`) ; lot M1-32 | M1 §7 ; M3 §3.3, §7 |

### 1.3 Décisions d'intégration (sans demande explicite, nécessaires à la cohérence)

| ID | Décision | Raison | Appliquée dans |
|---|---|---|---|
| INT-01 | **Hébergement et Loi 25** : région principale Azure Canada Est (Québec) si les services requis y sont offerts ; sinon, et pour toute copie hors Québec (région jumelée, sauvegardes, journaux), Rusan (Inde), passerelle de la FDA (États-Unis), Microsoft et autres fournisseurs : EFVP + entente écrite **avant** la production | Loi 25 art. 17 ; Canada Central = Toronto (constat M0 REQ-M0-058, M7 §11) | `01` §2, §8 ; `CLAUDE.md` §2 ; M0 REQ-M0-058, Q-01, Q-02 ; M7 §11 ; prérequis P-07 à P-09 (`03` §9) |
| INT-02 | **Soumissions** : un module amont demande une transmission par `POST /api/v1/m6/submissions` (synchrone, idempotent sur `sourceModule` + `sourceRef`, `deadlineId`) ; les événements `*.submission_requested` ne servent qu'à la traçabilité | Supprime la double création (événement + API) et les 7 événements consommés par M6 qui n'existaient chez aucun émetteur | `01` §5 ; `CLAUDE.md` §3 ; M1, M2, M4 §8 ; M6 §8 |
| INT-03 | **Preuve de respect d'une échéance de transmission** : le module propriétaire appelle `deadlines.markMet` ; `metAt` = réception officielle par Santé Canada (CESG : la plus tardive de l'*ACK Receipt* et du début du jour ouvrable réputé ; E2B : horodatage de l'ACK) ; canal sans accusé : horodatage prouvé de l'envoi | M0, M1, M2 et M6 décrivaient trois mécanismes et deux valeurs (`sentAt`, ACK) ; la réception officielle est la valeur la plus prudente (REQ-M6-008, REQ-M6-009) | `01` §5 ; M0 §8.2 ; M1 §3.1, §6 ; M2 §6 ; M6 §3.1, §8 |
| INT-04 | **Une seule signature `submitted` par `Submission`** (M6 sur le manifeste ; M1 pour un message E2B) | M1 et M6 exigeaient chacun une signature `submitted` pour le même envoi | `01` §5 ; `CLAUDE.md` §2 ; M1 §7 ; M6 §3.1 |
| INT-05 | **Frontière M1 ↔ M4 (vol, perte, détournement, contrefaçon)** : M1 signale (`icsr.case.special_situation_flagged`, aussi pour une information sans EI) ; M4 crée immédiatement l'incident RSD `undetermined` avec `knowledge_at = intakeReceivedAt`, les échéances 24 h et 72 h courent ; le `qp_rsd` qualifie, ou clôt `not_applicable` (aucun stock de Biomed ni de son mandataire) avec justification signée | M1 attendait un accusé de M4 que M4 ne prévoyait pas (aucun consommateur) | M1 §8 ; M4 §3.1 E, §3.2, §5 (énumération), §8, M4-14 |
| INT-06 | **Cas de littérature** : chemin unique `POST /api/v1/m1/cases/from-literature` ; retour par la réponse ou par `icsr.case.created` avec `sourceRef` | M1 consommait un événement que M3 ne publiait pas, M3 appelait une API que M1 n'exposait pas | M1 §7-8, M1-38 ; M3 §3.1, §8, §11 |
| INT-07 | Signification **`witnessed`** pour les témoins d'une destruction RSD (RSD art. 71) | M4 utilisait « S (témoin) », signification inexistante | M0 §5.2 ; `01` §5 ; M4 §4 |
| INT-08 | **Inspection** : M0 tient les sessions inspecteur (comptes `read_only_auditor`, périmètre, durée, journal des consultations, démasquage motivé) ; M7 tient l'inspection (avis, demandes, observations, CAPA) et délègue l'ouverture des sessions à M0 | `/inspection-sessions` (M0) et `/inspections/:id/sessions` + `/inspector/unmask` (M7) faisaient double emploi | M7 §7, M7-22 (2,5 → 1,5 j) |
| INT-09 | **Jours ouvrables** : un seul fournisseur, le `HolidayProvider` de M0 (calendriers `CA_FED`, `QC`, `ON`) ; la table `M6BusinessDay` est retirée | Deux calendriers concurrents (M0 et M6) | M0 §5.2, §6.1 ; M6 §5, §6, M6-22 |
| INT-10 | **Conservation ≠ échéance** : `M1_HC_CASE_RETENTION_25Y`, `M2_RETENTION_25Y`, `M3_LIT_RETENTION_25Y`, `M7_INCIDENT_REGISTER_RETENTION`, `M7_QUALITY_RECORDS_INDEFINITE`, `M4_SUPPLY_RETENTION_NO_PURGE` sont des classes de conservation (`RetentionClassDef`, M0 P5) et non des règles du moteur d'échéances | Éviter des échéances de 25 ans dans les files de travail ; la destruction suit P5 de M0 | M1, M2, M3, M4, M7 §6 ; `02` Règles |
| INT-11 | **M0 n'est pas abonné aux événements métier** (sauf M0 §8.2) : les modules appellent directement `search.index`, `tasks.create`, `notifications.notify`, `deadlines.*` | Plusieurs specs listaient « M0 (recherche), M0 (tâches) » comme consommateurs d'événements | §3 (colonne consommateurs) |
| INT-12 | **Registres en CI** : préfixe d'événement unique par module ; `RULE_CODE` préfixé `CORE_` ou `M<n>_`, unique ; tout événement consommé est publié par un seul émetteur | Exigence de la tâche d'intégration ; détecter les dérives pendant la construction parallèle | `CLAUDE.md` §2-3 ; M0-59 |
| INT-13 | Rôle de base **`employee`** (tout compte humain actif) | « Tout employé » (M1), « tous » (M7) n'avaient pas de rôle | `01` §6 ; M0 §4.2 ; M1 §4, §7 |
| INT-14 | **Un seul connecteur par source externe** : M5 est le seul lecteur de l'API des pénuries (HPS), des rappels de Santé Canada et de l'extrait Canada Vigilance ; M4 et M1/M2 consomment `regwatch.*` | M4-13 (lecture HPS) et M1-16 (extrait CV) dupliquaient M5-17 et M5-18 | M1 §8, M1-16 ; M4 §8, §11.1, M4-13 |
| INT-15 | **Flags de module** gérés par M0 (`FeatureFlag.ownerModule`, `ConfigChangeRequest`, approbation par le responsable du domaine) ; `PUT /api/v1/m1/config/flags/{key}` retiré | Double voie de changement de configuration (REQ-M0-005) | M1 §7-8 |
| INT-16 | **Revues périodiques** : propriété M7 (`M7_ACCESS_REVIEW` 90 j, `M7_AUDIT_TRAIL_REVIEW`, `M7_PERIODIC_REVIEW`, `M7_RESTORE_TEST` 90 j) ; M0 fournit rapports et tâches techniques ; revue des PNF par `CORE_DOC_PERIODIC_REVIEW` | Règles en double M0/M7 avec des valeurs différentes ; la plus courte est retenue | M0 §6.2 ; M7 §6 |
| INT-17 | **Conventions de chemins** : contrats sous `packages/contracts/src/…` ; routes web sous `apps/web/app/[locale]/…` ; aucune règle de module dans `packages/deadlines` | Chemins divergents entre specs (ex. M6-22 écrivait dans un paquet de M0) | `01` §3 ; M6-22 |

---

## 2. Registre unique des règles d'échéance

**Règles du registre** : (1) le code commence par `CORE_` (M0) ou `M<n>_` (module propriétaire) et il est unique ; (2) une règle est déclarée par un seul module, dans `packages/contracts/src/deadlines/<m>.ts`, et planifiée par lui seul ; (3) les « jours ouvrables » sont comptés en **jours civils** tant que le flag `deadlines.business_days.<RULE_CODE>` n'est pas approuvé (prudence) ; (4) aucun report de fin de semaine ou de jour férié sans flag `deadlines.holiday_extension.<RULE_CODE>` approuvé ; (5) le module propriétaire marque la règle `met` (INT-03). Le détail (rappels, escalade, preuve) reste au §6 de la spec du module. Les lignes ~~barrées~~ sont retirées ; les « classes de conservation » ne sont pas planifiées par le moteur (INT-10) ; les « barrières » bloquent un déploiement sans date d'échéance ; une « action (pas de calcul) » agit sur une autre échéance (ex. fermeture `waived`) et n'est pas planifiée.

Synthèse (vérifiée par `lint:registry`) : **167 lignes** (170 codes : la ligne 77 de M4 regroupe les 3 rapports préliminaires, la ligne 125 de M5 les 2 statistiques RAMQ) — 161 lignes en vigueur, dont 6 classes de conservation, 2 barrières et 1 action (pas de calcul), soit **152 règles datées** ; 6 lignes retirées (doublons, INT-16 et C-03). Par module (lignes / en vigueur / datées) : M0 10 / 6 / 6 ; M1 18 / 18 / 16 ; M2 29 / 29 / 28 ; M3 11 / 11 / 10 (+ 1 renvoi aux règles M1, non compté) ; M4 42 / 41 / 40 ; M5 22 / 22 / 22 ; M6 11 / 11 / 11 ; M7 23 / 22 / 18 ; M8 1 / 1 / 1.

**Base légale** : texte abrégé de la colonne « Base » de la REQ citée (spec du module, §2). « interne » = cible fixée par Biomed (SOP), paramétrable, sans base réglementaire.

| # | RULE_CODE | Module | Jour 0 | Délai | Forme de calcul (M0 §6.1) | Base légale (abrégée) | REQ |
|---|---|---|---|---|---|---|---|
| 1 | ~~CORE_BACKUP_RESTORE_TEST~~ | M0 | — | — | retirée (C-03, INT-16) | intégration (04 §6) | — |
| 2 | ~~CORE_ACCESS_REVIEW~~ | M0 | — | — | retirée (C-03, INT-16) | intégration (04 §6) | — |
| 3 | ~~CORE_AUDIT_TRAIL_REVIEW~~ | M0 | — | — | retirée (C-03, INT-16) | intégration (04 §6) | — |
| 4 | ~~CORE_SYSTEM_PERIODIC_EVALUATION~~ | M0 | — | — | retirée (C-03, INT-16) | intégration (04 §6) | — |
| 5 | `CORE_ARCHIVE_READABILITY_CHECK` | M0 | Dernière vérification ou changement majeur | 365 jours civils, ou 30 jours après un changement majeur | calendar_days | [A11] §4.17 | M0-046 |
| 6 | `CORE_DOC_PERIODIC_REVIEW` | M0 | `effective_at` de la version en vigueur | `DocumentTypePolicy.periodic_review_months` (24 mois proposés pour le… | months | **à confirmer** | — |
| 7 | `CORE_SIGNATURE_STEP` | M0 | Création de l'étape | 3 jours civils (paramètre) | calendar_days | interne | — |
| 8 | `CORE_INSPECTOR_ACCESS_EXPIRY` | M0 | Date d'ouverture | `access_expires_at` (`explicit`) | explicit | interne | — |
| 9 | `CORE_DISPOSAL_REVIEW` | M0 | Date d'admissibilité | 90 jours civils | calendar_days | interne | — |
| 10 | `CORE_IMPORT_REVIEW` | M0 | Fin de l'ingestion du lot | 30 jours civils (paramètre) | calendar_days | interne | — |
| 11 | `M1_HC_SERIOUS_DOMESTIC_ADR_15D` | M1 | `IcsrCase.day0At` (version initiale) | 15 j | calendar_days | RAD C.01.017a); RAD C.01.017 ; LD-EI §2.1, §3.6 ; GUI-0102 (… | M1-002, M1-005 |
| 12 | `M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D` | M1 | idem | 15 j | calendar_days | RAD C.01.017b); Avis 4.3 (19 févr. 2026) ; LD-EI §2.1.2 | M1-003, M1-011 |
| 13 | `M1_HC_DOMESTIC_UNUSUAL_LOE_15D` | M1 | idem | 15 j | calendar_days | RAD C.08.007(1)h), C.08.008 ; LD-EI §2.2.4 | M1-025 |
| 14 | `M1_HC_SIGNIFICANT_FOLLOWUP_15D` | M1 | `IcsrCaseVersion.day0At` (réception du suivi) | 15 j | calendar_days | LD-EI §3.4 ; GUI-0102 « Suivi » ; E2D(R1) §5… | M1-014 |
| 15 | `M1_HC_DOWNGRADE_STOP` | M1 | — | ferme l'échéance au statut `waived`, avec justification signée par pv… | action (pas de calcul) | LD-EI §3.4 ; GUI-0102 « Suivi » ; E2D(R1) §5… | M1-014 |
| 16 | `M1_HC_NULLIFICATION_INTERNAL_15D` | M1 | date de confirmation | 15 j (**interne**, aucun délai réglementaire trouvé) | calendar_days | GUI-0102 « Doublons » ; LD-EI §3.6 ; E2D(R1)…; IG E2B §3.5.1 ; E2D(R1) §6.6 | M1-016, M1-040 |
| 17 | `M1_HC_AMENDMENT_INTERNAL_30D` | M1 | date de création de la version (pas de nouveau jour 0) | 30 j (interne) | calendar_days | E2D(R1) §5.2 | M1-015 |
| 18 | `M1_HC_ACK_EXPECTED_2BD` | M1 | `sentAt` | 2 jours ouvrables (interne, à confirmer avec le BGRPC) | business_days (civils par défaut) | IG E2B (section ACK) | M1-039 |
| 19 | `M1_HC_ACK_REJECT_RESUBMIT_1BD` | M1 | réception de l'ACK | 1 jour ouvrable, **et** au plus tard à l'échéance réglementaire d'ori… | business_days (civils par défaut) | IG E2B (section ACK) | M1-039 |
| 20 | `M1_PARTNER_OUTBOUND_SERIOUS` | M1 | `day0At` | `IcsrSdeaTerms.outboundSeriousDays` (prudent par défaut : **2 jours c… | calendar_days | GUI-0102 « Ententes contractuelles » (#a7) e… | M1-017 |
| 21 | `M1_PARTNER_OUTBOUND_NONSERIOUS` | M1 | `day0At` | `outboundNonSeriousDays` (défaut 30 j) | calendar_days | GUI-0102 « Ententes contractuelles » (#a7) e… | M1-017 |
| 22 | `M1_PARTNER_INBOUND_TIMELINESS` | M1 | `partnerReceivedAt` | `inboundSeriousDays` / `inboundNonSeriousDays` | calendar_days | RAD C.01.017 ; LD-EI §2.1, §3.6 ; GUI-0102 (…; GUI-0102 « Ententes contractuelles » (#a7) e… | M1-005, M1-017 |
| 23 | `M1_PARTNER_RECONCILIATION` | M1 | début de période | mensuelle par défaut (`reconciliationFrequency`) | months | GUI-0102 « Ententes contractuelles » (#a7) e… | M1-017 |
| 24 | `M1_INT_FOLLOWUP_ATTEMPTS` | M1 | `day0At` | 1re demande à J+3, relances à J+14 et J+28, puis arrêt justifié | calendar_days | LD-EI §3.4 ; GUI-0102 « Suivi » ; E2D(R1) §5…; LD-EI §2.2.2 ; E2D(R1) §5.1.3.3, §6.4.1.2 | M1-014, M1-026 |
| 25 | `M1_INT_PREGNANCY_OUTCOME` | M1 | `day0At` | date prévue d'accouchement + 30 j, puis suivi du nourrisson selon la… | calendar_days | LD-EI §2.2.2 ; E2D(R1) §5.1.3.3, §6.4.1.2 | M1-026 |
| 26 | `M1_RSD_ALERT_TO_M4` | M1 | création de l'indicateur | **immédiat** (événement), avec accusé de M4 attendu dans les 4 h ouvr… | hours (immédiat ; accusé 4 h) | RSD (DORS/2025-242) art. 68, 69 | M1-041 |
| 27 | `M1_HC_CASE_RETENTION_25Y` | M1 | `createdAt` | 25 ans | classe de conservation (INT-10) | RAD C.01.020 ; LD-EI §3.7 ; GUI-0102 « Tenue… | M1-031 |
| 28 | `M1_MEDDRA_UPVERSION` | M1 | date de publication | activation dans 60 j (interne, à confirmer avec le BGRPC) | calendar_days | LD-EI §3.5 ; GUI-0102 « Soumettre » ; page M… | M1-020 |
| 29 | `M2_HC_ASR_DLP` | M2 | `periodStart` du rapport | Échéance = `periodEnd` (DLP) : gel des données | explicit (DLP) | RAD C.01.018(1)-(2) ; ligne directrice RS, «… | M2-001 |
| 30 | `M2_HC_ASR_FINALIZE_70D` | M2 | DLP (jour 0 selon E2C(R2)) | 70 j civils (90 si la période dépasse 12 mois) ; paramètre `m2.asr.fi… | calendar_days | Ligne directrice RS ; ICH E2C(R2) §2.8.3 | M2-009 |
| 31 | `M2_HC_ASR_REQUEST_DUE` | M2 | `M2HcRequest.receivedAt` | Échéance fixe de la lettre ; à défaut, provisoire `m2.hcRequest.provi… | explicit | RAD C.01.018(5)-(6) ; avis du 4 sept. 2026 ;… | M2-005 |
| 32 | `M2_HC_IRSR_DUE` | M2 | `receivedAt` | Échéance fixe de la lettre ; avertissement si moins de 30 j sans `ser… | explicit | RAD C.01.019 ; ligne directrice RS (IRSR) ;… | M2-011 |
| 33 | `M2_HC_CASE_FORMS_DUE` | M2 | `receivedAt` | Échéance fixe de la lettre (C.01.018(5)-(6)) | explicit | RAD C.01.018(5)-(6) ; avis du 4 sept. 2026 ;… | M2-005 |
| 34 | `M2_HC_VANESSA_ORDER_DUE` | M2 | `receivedAt` | Échéance fixe de l'ordre (21.1, 21.2, 21.31 ou 21.32) | explicit | LAD 21.1 à 21.32 ; RAD C.01.052 et C.01.053 | M2-031 |
| 35 | `M2_HC_SIG_CHANGE_NOTIFY` | M2 | `M2SignificantChangeNotice.conclusionAt` | « Sans tarder » : cible `m2.sigChange.targetHours` = 72 h (**à confir… | hours | RAD C.01.018(4) ; ligne directrice RS | M2-004 |
| 36 | `M2_HC_FOREIGN_ACTION_72H` | M2 | `M2ForeignAction.awarenessAt` | **72 h** | hours | RAD C.01.050(2)-(3) ; ligne directrice mesur… | M2-021 |
| 37 | `M2_HC_FOREIGN_FOLLOWUP` | M2 | `submittedAt` si `followUpDecisionPending` | Aucun délai réglementaire ; cible interne `m2.foreign.followUpDays` =… | calendar_days | Ligne directrice mesures étrangères | M2-025 |
| 38 | `M2_HC_FOREIGN_EMAIL_FALLBACK_ESG` | M2 | heure d'envoi du courriel de secours | « Sans délai » : 1 j ouvrable (interne, **à confirmer**) | business_days (civils par défaut) | Ligne directrice mesures étrangères | M2-024 |
| 39 | `M2_FOREIGN_WATCH_CYCLE` | M2 | dernière exécution réussie par autorité | `checkEveryHours` (24 h par défaut ; maximum 72 h, imposé par validat… | hours | GUI-0102 ; liste des autorités | M2-022 |
| 40 | `M2_SIGNAL_DETECTION_CYCLE` | M2 | dernière exécution par règle | `cadenceDays` (30 j par défaut ; justification obligatoire) | calendar_days | GUI-0102 | M2-014 |
| 41 | `M2_SIGNAL_VALIDATION` | M2 | `detectedAt` | 30 j civils (interne, inspiré de GVP IX, **à confirmer** par SOP Biom… | calendar_days | GUI-0102 | M2-015 |
| 42 | `M2_SIGNAL_ASSESSMENT` | M2 | `validatedAt` | `high` 30 j, `medium` 60 j, `low` 90 j (interne, **à confirmer**) | calendar_days | GUI-0102 | M2-016 |
| 43 | `M2_SAFETY_MEETING_CYCLE` | M2 | dernière réunion | 30 j (interne, selon le risque) | calendar_days | GUI-0102 | M2-016 |
| 44 | `M2_HC_RMP_CLARIFICATION` | M2 | réception de la demande de clarification | Échéance de la lettre ; à défaut **15 j** (borne prudente de la fourc… | explicit | Ligne directrice PGR (en vigueur le 1er juil… | M2-027 |
| 45 | `M2_HC_RMP_UPDATE_ON_CHANGE` | M2 | décision « mise à jour du PGR » (action d'un signal) | « Dès que possible » : cible 30 j (**à confirmer**) | calendar_days | Ligne directrice PGR (en vigueur le 1er juil… | M2-027 |
| 46 | `M2_HC_CSO_PROPOSED_TC_90D` | M2 | `proposedTcNoticeAt` | 90 j civils (occasion de se faire entendre) | calendar_days | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 47 | `M2_HC_CSO_TRMP_90D` | M2 | `tcLetterDate` | **90 j civils** | calendar_days | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 48 | `M2_HC_CSO_TRMP_ANNUAL` | M2 | `acceptedAt`, puis la dernière mise à jour | 12 mois ; alignement proposé avec la DLP du RSA | months | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 49 | `M2_HC_CSO_RETRO_PASS_24M` | M2 | `tcLetterDate` | 24 mois (fin de l'étude) | months | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 50 | `M2_HC_CSO_RETRO_PASS_REPORT_30M` | M2 | `tcLetterDate` | 30 mois (rapport final) | months | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 51 | `M2_HC_CSO_PROSP_PASS_FINAL_48M` | M2 | `tcLetterDate` | 48 mois (rapport final ; rapport intermédiaire à mi-étude) | months | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 52 | `M2_HC_CSO_MULTISURV_ANNUAL` | M2 | `tcLetterDate` | 12 mois, puis tous les 12 mois | months | RAD C.01.014.21 ; LAD 21.7 ; ligne directric… | M2-030 |
| 53 | `M2_HC_HPRC_STANDARD` | M2 | `agreedWithHcAt` | 25 jours ouvrables ; si `m2.hprc.useBusinessDays=false` (valeur par d… | business_days (civils par défaut) | Ligne directrice CRPS (2022) | M2-032 |
| 54 | `M2_HC_HPRC_EXPEDITED` | M2 | `agreedWithHcAt` | 10 j ouvrables (10 j civils par défaut) | business_days (civils par défaut) | Ligne directrice CRPS (2022) | M2-032 |
| 55 | `M2_HC_HPRC_URGENT_48H` | M2 | `agreedWithHcAt` | 48 h | hours | Ligne directrice CRPS (2022) | M2-032 |
| 56 | `M2_HC_HPRC_DISTRIBUTION_14D` | M2 | `disseminatedAt` | **14 j civils** | calendar_days | Ligne directrice CRPS (2022) | M2-032 |
| 57 | `M2_RETENTION_25Y` | M2 | création de l'enregistrement | 25 ans (aucune purge avant ; purge ensuite seulement sur décision QA) | classe de conservation (INT-10) | RAD C.01.020 ; GUI-0102 | M2-012 |
| 58 | `M3_LIT_SEARCH_CYCLE` | M3 | `windowTo` de la dernière exécution `completed`, par s… | `frequencyDays` (7 par défaut ; 14 au plus sans justification signée) | calendar_days | GUI-0102, « Veille environnementale » ; lign… | M3-001 |
| 59 | `M3_LIT_MANUAL_IMPORT` | M3 | `scheduledFor` d'une exécution `manual_pending` | 2 j | calendar_days | GUI-0102, « Veille environnementale » ; lign… | M3-001 |
| 60 | `M3_LIT_L1_SCREEN` | M3 | `M3Article.firstRetrievedAt` | 3 j (interne, **à confirmer**, SOP Biomed) | calendar_days | GUI-0102 | M3-006 |
| 61 | `M3_LIT_FULLTEXT_REQUEST` | M3 | décision L1 `potential_icsr` ou `needs_full_text` | Demande dans 1 j ; réception visée en 5 j (interne, **à confirmer**) | calendar_days | GUI-0102 | M3-006 |
| 62 | `M3_LIT_L2_REVIEW` | M3 | `receivedAt` du texte intégral, ou décision L1 si le r… | 3 j (interne) | calendar_days | Ligne directrice EI §3.1, §3.2, §4.1.3 | M3-009 |
| 63 | `M3_LIT_CASE_HANDOFF` | M3 | jour 0 du cas (§3.2) | 2 j pour créer le cas dans M1 (interne), ce qui laisse au moins 13 j… | calendar_days | Ligne directrice EI §2.1, §3.4, §3.6, §4.1.3 | M3-010 |
| 65 | `M3_LIT_LOCAL_SOURCE_REVIEW` | M3 | dernière revue de la source | `reviewEveryDays` (30 par défaut, ou à chaque numéro) | calendar_days | GUI-0102 ; ligne directrice EI §4.1.3 | M3-002 |
| 66 | `M3_LIT_STRATEGY_REVIEW` | M3 | approbation de la version | 365 j ; **30 j** après un événement `safety.signal.validated` sur la… | calendar_days | GUI-0102 | M3-003 |
| 67 | `M3_LIT_QC_SAMPLE` | M3 | 1er jour du mois | 10 j | calendar_days | GUI-0102 | M3-004 |
| 68 | `M3_LIT_PERIOD_SUMMARY` | M3 | événement `safety.report.data_locked` | 10 j (laisse au moins 60 j avant `M2_HC_ASR_FINALIZE_70D`) | calendar_days | Ligne directrice RS (FDR) ; ICH E2C(R2) §3.11 | M3-015 |
| 69 | `M3_LIT_RETENTION_25Y` | M3 | création | 25 ans | classe de conservation (INT-10) | RAD C.01.020 ; GUI-0102 | M3-016 |
| 70 | `M4_RECALL_HC_INITIAL_24H` | M4 | `M4Recall.decisionAt` | 24 h — day0 + 24 h | hours | RAD C.01.051(1); GUI-0039 (Références) ; FRM-0356 | M4-001, M4-006 |
| 71 | `M4_RECALL_COMMS_PRELAUNCH` | M4 | `decisionAt` | Avant `plannedStartAt` — due = `plannedStartAt` ; **verrou** du lance… | explicit | RAD C.01.051(2) | M4-002 |
| 72 | `M4_RECALL_HC_STRATEGY_72H` | M4 | `decisionAt` | 72 h — day0 + 72 h | hours | RAD C.01.051(3); GUI-0039 | M4-003, M4-008 |
| 73 | `M4_RECALL_CUSTOMER_NOTICE_T1_24H` | M4 | `sent_at` du FRM-0356 initial | 24 h — si classe I | hours | GUI-0039 ; annexe B | M4-007 |
| 74 | `M4_RECALL_CUSTOMER_NOTICE_T2_2BD` | M4 | idem | 2 jours ouvrables (civils par défaut) — si classe II | business_days (civils par défaut) | GUI-0039 ; annexe B | M4-007 |
| 75 | `M4_RECALL_CUSTOMER_NOTICE_T3_3BD` | M4 | idem | 3 jours ouvrables (civils par défaut) — si classe III | business_days (civils par défaut) | GUI-0039 ; annexe B | M4-007 |
| 76 | `M4_RECALL_HC_ADDITIONAL_COMMS` | M4 | `hcRequestReceivedAt` | Fixé par le ministre — due saisi | explicit | RAD C.01.051(2) | M4-002 |
| 77 | `M4_RECALL_PRELIM_REPORT_T1_5BD / _T2_10BD / _T3_15BD` | M4 | `hcRequestReceivedAt` | 5 / 10 / 15 jours ouvrables (civils par défaut) — selon la classe | business_days (civils par défaut) | GUI-0039 | M4-009 |
| 78 | `M4_RECALL_FOLLOWUP_NONRESPONDER` | M4 | `notifiedAt` du destinataire | Paramètre SOP (défaut : 2 j, 5 j, 10 j) — relances successives | calendar_days | GUI-0039 | M4-009 |
| 79 | `M4_RECALL_FINAL_REPORT_30D` | M4 | `M4Recall.endedAt` | 30 jours — day0 + 30 j | calendar_days | RAD C.01.051(4); GUI-0039 ; POL-0016 | M4-004, M4-010 |
| 80 | `M4_RECALL_ORDERED_START_24H` | M4 | début du rappel ordonné | 24 h — si `orderedByMinister` | hours | LAD 21.3 ; GUI-0039 | M4-015 |
| 81 | `M4_RECALL_ORDERED_END_24H` | M4 | fin du rappel ordonné | 24 h — idem | hours | LAD 21.3 ; GUI-0039 | M4-015 |
| 82 | `M4_RECALL_MOCK_ANNUAL` | M4 | dernier rappel réel ou simulé | 12 mois (à confirmer) — récurrent | months | RAD C.02.012(1)a) ; GUI-0001, C.02.012, inte… | M4-013 |
| 83 | `M4_COMPLAINT_TRIAGE_1BD` | M4 | `M4Complaint.receivedAt` | 1 jour ouvrable — civil par défaut | business_days (civils par défaut) | GUI-0001, C.02.015 interp. 2, 6 et 6.1 | M4-017 |
| 84 | `M4_COMPLAINT_AE_HANDOFF_1D` | M4 | `receivedAt` | 1 jour — si `hasAdverseEvent` | calendar_days | RAD C.01.017 | M4-019 |
| 85 | `M4_COMPLAINT_INVESTIGATION_30D` | M4 | `receivedAt` | 30 jours (paramètre) — — | calendar_days | GUI-0001, C.02.015 interp. 2, 6 et 6.1 | M4-017 |
| 86 | `M4_SHORTAGE_ANTICIPATED_GT6M` | M4 | `anticipatedStartDate` | ≥ 6 mois avant — due = `anticipatedStartDate` − 6 mois (au jour précé… | offset_before | C.01.014.9(2)a) | M4-021 |
| 87 | `M4_SHORTAGE_ANTICIPATED_LE6M_5D` | M4 | `signalAt` (indicateur) sinon `determinedAt` | 5 jours — day0 + 5 j | calendar_days | C.01.014.9(2)b) | M4-022 |
| 88 | `M4_SHORTAGE_UNANTICIPATED_5D` | M4 | `identifiedAt` (constat) | 5 jours — day0 + 5 j | calendar_days | C.01.014.9(2)c) | M4-023 |
| 89 | `M4_SHORTAGE_UPDATE_2D` | M4 | `M4ShortageUpdate.changeIdentifiedAt` | 2 jours — day0 + 2 j ; une échéance par changement | calendar_days | C.01.014.9(3) | M4-024 |
| 90 | `M4_SHORTAGE_END_2D` | M4 | `actualEndDate` (capacité de répondre) | 2 jours — day0 + 2 j | calendar_days | C.01.014.9(4) | M4-025 |
| 91 | `M4_DISCONTINUATION_GT12M` | M4 | `discontinuationDate` | ≥ 12 mois avant — due = date − 12 mois ; s'applique si date − `decisi… | offset_before | C.01.014.91(1) à (3) (DORS/2026-96 : préavis… | M4-027 |
| 92 | `M4_DISCONTINUATION_LE12M_5D` | M4 | `decisionAt` | 5 jours — day0 + 5 j | calendar_days | C.01.014.91(1) à (3) (DORS/2026-96 : préavis… | M4-027 |
| 93 | `M4_DISCONTINUATION_UPDATE_5D` | M4 | changement constaté | 5 jours — day0 + 5 j | calendar_days | C.01.014.91(1) à (3) (DORS/2026-96 : préavis… | M4-027 |
| 94 | `M4_DISCONTINUATION_MINISTER_30D` | M4 | `discontinuationDate` | 30 jours — day0 + 30 j | calendar_days | C.01.014.7(1) ; C.01.014.91(4) | M4-028 |
| 95 | `M4_NO_SALE_12M_MINISTER_30D` | M4 | `periodEndAt` = dernière vente + 12 mois | 30 jours — day0 + 30 j ; alerte préventive à dernière vente + 10 mois | calendar_days | C.01.014.71 | M4-029 |
| 96 | `M4_SHORTAGE_HC_INFO_REQUEST` | M4 | `M4AuthorityRequest.receivedAt` | Fixé par le ministre — due saisi | explicit | C.01.014.93 | M4-030 |
| 97 | ~~M4_HPS_PASSWORD_ROTATION_90D~~ | M4 | **Retirée (doublon)** : le compte du site des pénuries… | — — — | retirée (C-03, INT-16) | Bulletin des licences d'établissement n° 193… | M4-031 |
| 98 | `M4_RAMQ_STOCK_INFO_24H` | M4 | `M4AuthorityRequest.receivedAt` | 24 h — day0 + 24 h | hours | *Loi sur l'assurance médicaments* (A-29.01),… | M4-033 |
| 99 | `M4_RSD_THEFT_POLICE_24H` | M4 | `M4RsdIncident.knowledgeAt` (ou `agentDiscoveredAt`, i… | 24 h — programmée pour `theft` **et** `undetermined` | hours | RSD 68(2)b)(i) | M4-040 |
| 100 | `M4_RSD_THEFT_MINISTER_72H` | M4 | `knowledgeAt` | 72 h — si `theft` ou `undetermined` | hours | RSD 68(2)b)(ii) | M4-041 |
| 101 | `M4_RSD_LOSS_MINISTER_72H` | M4 | `knowledgeAt` | 72 h — si `unexplained_loss`, `inventory_discrepancy` hors seuil, `tr… | hours | RSD 68(2)a); CS-GD-016 | M4-042, M4-047, M4-049 |
| 102 | `M4_RSD_LICENCE_PERMIT_LOSS_72H` | M4 | `knowledgeAt` | 72 h — si `licence_permit_loss` | hours | RSD art. 67 | M4-044 |
| 103 | `M4_RSD_SUSPICIOUS_TX_72H` | M4 | `knowledgeAt` | 72 h — si `suspicious_transaction` | hours | RSD 69(1) et (3) ; CS-GD-016 | M4-045 |
| 104 | `M4_RSD_RECEIPT_COUNT_24H` | M4 | `occurredAt` d'une réception ou d'un retour | 24 h — inventaire perpétuel mis à jour | hours | CS-GD-016 | M4-052 |
| 105 | `M4_RSD_MONTH_END_COUNT` | M4 | dernier jour du mois, 00 h 00 | Avant la première transaction du mois suivant (défaut : 1er jour, 08… | anchor (fin de mois) | CS-GD-016 | M4-052 |
| 106 | `M4_RSD_MONTHLY_REPORT_15D` | M4 | dernier jour du mois | 15 jours — due = 15 du mois suivant, 23 h 59 | anchor (15 du mois suivant) | RSD 85(1)a) à d); CS-GD-016 ; revision.md C-10 | M4-050, M4-051 |
| 107 | `M4_RSD_MONTHLY_RESUBMISSION` | M4 | découverte de l'écart | 5 jours (paramètre ; à confirmer avec la SSN) — — | calendar_days | CS-GD-016 ; revision.md C-10 | M4-051 |
| 108 | `M4_RSD_FINAL_REPORT_3M` | M4 | expiration ou révocation de la licence (`RegulatoryAut… | 3 mois — day0 + 3 mois | months | RSD 85(2) | M4-053 |
| 109 | `M4_RSD_DESTRUCTION_DECLARATION` | M4 | `M4Destruction.performedAt` | Immédiat (défaut : 24 h) — si `offsite_vendor` : déclaration du fourn… | hours | RSD art. 72 ; CS-GD-016 | M4-057 |
| 110 | `M4_RSD_PENDING_DESTRUCTION_AGE` | M4 | entrée en `pending_destruction` | 90 jours (paramètre) — alerte de stock en attente | calendar_days | RSD art. 71 à 74 ; CS-GD-016 | M4-055 |
| 111 | `M5_MARKET_NOTIFICATION_30D` | M5 | Date de la 1re vente du DIN | 30 | calendar_days | [RAD] C.01.014.3 | M5-007 |
| 112 | `M5_LABEL_SYNC_LICENSOR_30D` | M5 | Date de connaissance de la mise à jour des étiquettes… | 30 | calendar_days | [TA] s. 2.4.5 | M5-002 |
| 113 | `M5_RSD_RENEWAL_PREP` | M5 | `expiresAt` de la licence RSD | échéance = jour 0 − 120 (tâche ouverte à −180) | offset_before | [RSD] art. 15, 19 | M5-013 |
| 114 | `M5_RSD_IMPORT_PERMIT_EXPIRY` | M5 | `expiresAt` du permis (≤ 180 j) | échéance = jour 0 | calendar_days | [RSD] art. 34 à 39 ; CS-GD-016 | M5-015 |
| 115 | `M5_RSD_IMPORT_DECLARATION_15D` | M5 | Date du dédouanement (ou date d'expiration sans import… | 15 | calendar_days | [RSD] art. 34 à 39 ; CS-GD-016 | M5-015 |
| 116 | `M5_RSD_CESSATION_NOTICE_30D` | M5 | Date de cessation prévue | échéance = jour 0 − 30 | offset_before | [RSD] art. 26, 29 | M5-014 |
| 117 | `M5_RSD_NEW_PRODUCT_NOTICE` | M5 | Date prévue du 1er produit fini ou de la modification… | échéance = jour 0 − 30 (valeur prudente ; **à confirmer**) | offset_before | [RSD] art. 26, 29 | M5-014 |
| 118 | `M5_STERILE_ACTIVITY_NOTICE_60D` | M5 | Date prévue de la 1re activité visant un produit stéri… | échéance = jour 0 − 60 | offset_before | Modalités de la LEPP 101061-B (8 déc. 2025) | M5-018 |
| 119 | `M5_OCS_INTENT_TO_REFUSE_10D` | M5 | Réception d'un avis d'intention de refuser | 10 | calendar_days | Politique du BSC | M5-011 |
| 120 | `M5_DEL_DEFICIENCY_RESPONSE` | M5 | Réception d'un avis de lacunes (LEPP) | 30 (prudent : jours civils au lieu de 30 jours ouvrables ; flag `M5_D… | business_days (civils par défaut) | [RAD] C.01A.004, C.01A.005 ; [GUI-0127] | M5-016 |
| 121 | `M5_DEL_ANNUAL_REVIEW` | M5 | 1er avril de chaque année | échéance = jour 0 − 1 (31 mars) ; tâche ouverte le 1er février | anchor (31 mars) | [RAD] C.01A.004, C.01A.005 ; [GUI-0127] | M5-016 |
| 122 | `M5_ANNUAL_DRUG_NOTIFICATION` | M5 | 1er octobre | échéance = 15 août (prudent ; **à confirmer**) | anchor (15 août) | [RAD] C.01.014.5 | M5-008 |
| 123 | `M5_RIGHT_TO_SELL_PAYMENT_30D` | M5 | Date de la facture (≈ 1er octobre) | 30 | calendar_days | Arrêté sur les prix ; ligne directrice sur l… | M5-006 |
| 124 | `M5_SME_STATUS_RENEWAL` | M5 | Date d'expiration du statut (inscription + 1 an) | échéance = jour 0 − 30 ; et contrôle bloquant au dépôt | offset_before | Page « Facturation, paiement et atténuation… | M5-005 |
| 125 | `M5_RAMQ_STATS_H1 / _H2` | M5 | 1er septembre / 1er mars | échéance = jour 0 | anchor (1er sept. / 1er mars) | Loi sur l'assurance médicaments (A-29.01) ;… | M5-019 |
| 126 | `M5_RAMQ_GENERIC_ANNUAL_REPORT` | M5 | 1er mars | échéance = jour 0 | anchor (1er mars) | Loi sur l'assurance médicaments (A-29.01) ;… | M5-019 |
| 127 | `M5_REGCHANGE_COMMENT` | M5 | Date limite de commentaires (Partie I ou consultation) | échéance = jour 0 − 7 (décision interne) | offset_before | — | M5-026 |
| 128 | `M5_REGCHANGE_ASSESS` | M5 | Détection (`screened`) | `critical` 2 ; `high` 5 ; `medium` 15 | calendar_days | §3.5 | — |
| 129 | `M5_ALERT_TRIAGE` | M5 | Création de l'alerte | `critical` 1 ; `high` 5 ; autres 10 | calendar_days | §3.4 | — |
| 130 | `M5_FACT_REVALIDATION_90D` | M5 | `verifiedAt` du fait de référence utilisé dans un dépôt | 90 | calendar_days | `CLAUDE.md` §2 ; REQ-M0-034 (ALCOA+), REQ-M0… | M5-027 |
| 131 | `M5_MONTHLY_REPORT` | M5 | 1er du mois | 7 | calendar_days | P8 | — |
| 132 | `M5_HC_CLOCK_<code de norme>` | M5 | `acknowledgedAt` (ou dossier complet) + jours d'arrêt | `M5ServiceStandard.totalDays` | calendar_days (horloge informative) | [NR] | M5-003 |
| 133 | `M6_CESG_HC_ACK_OVERDUE` | M6 | Réception du MDN | 4 h ouvrables (param.) | hours | interne | — |
| 134 | `M6_MDN_OVERDUE` | M6 | `sentAt` | 1 h (param. ; plusieurs heures si > 1 Go) | hours | interne | — |
| 135 | `M6_E2B_ACK_OVERDUE` | M6 | MDN de CVP | 24 h (à confirmer, TPMO) | hours | interne | — |
| 136 | `M6_CUTOFF_RISK` | M6 | `Deadline.due_at` amont | Alerte si pas en file au moins 1 jour civil avant l'échéance amont (due = jour 0 − 1 ; valeur prudente, remplace 16 h HE / 16 h 30 si > 5 Go ; INT-FINAL) | offset_before | interne | — |
| 137 | `M6_DOSSIER_ID_WINDOW` | M6 | `plannedFilingDate` | Ouvre à J-56 ; alerte si pas de numéro à J-10 | offset_before | interne | — |
| 138 | `M6_CERT_EXPIRY` | M6 | `M6Certificate.notAfter` | Rappels dès J-90 ; échéance à J-7 (blocage du mode `direct`) | offset_before | interne | — |
| 139 | `M6_SHORTAGES_PASSWORD` | M6 | Dernière réinitialisation | 90 jours (REQ-M6-032) | calendar_days | interne | — |
| 140 | `M6_PORTAL_PROOF` | M6 | Création de la tâche d'envoi manuel | 1 jour ouvrable | business_days (civils par défaut) | interne | — |
| 141 | `M6_FALLBACK_SWITCH` | M6 | Déclaration de panne | Si une échéance amont tombe dans moins de 24 h, la tâche de repli est… | hours | interne | — |
| 142 | `M6_REP_VERSION_WATCH` | M6 | Chaque lundi | Lecture de la page des versions REP ; alerte si changement | calendar_days | interne | — |
| 143 | `M6_RECONCILIATION_DAILY` | M6 | 06 h HE chaque jour | Rapprochement J-1 | calendar_days | interne | — |
| 144 | `M7_RELEASE_GATE` | M7 | Candidat de version | Avant la mise en production (bloquant) | barrière (non datée) | interne | — |
| 145 | `M7_PERIODIC_REVIEW` | M7 | Dernière revue | 365 j (risque élevé) / 730 j (moyen) (interne ; Annex 11 §11) | calendar_days | interne | — |
| 146 | ~~M7_SOP_REVIEW~~ | M7 | **Retirée (doublon)** : la revue périodique des PNF ut… | — | retirée (C-03, INT-16) | interne | — |
| 147 | `M7_TRAINING_BEFORE_EFFECTIVE` | M7 | Approbation d'une version de PNF | Avant la date d'effet (REQ-M7-026) | explicit (date d effet) | interne | — |
| 148 | `M7_NEW_HIRE_TRAINING` | M7 | Attribution d'un rôle | Avant la première action dans la fonction (interne) | calendar_days | interne | — |
| 149 | `M7_DEVIATION_INVESTIGATION` | M7 | `detectedAt` | 30 j (interne) | calendar_days | interne | — |
| 150 | `M7_CAPA_PLAN` | M7 | Création de la CAPA | 30 j ; 5 j si risque 1 GVP (interne) | calendar_days | interne | — |
| 151 | `M7_CAPA_EFFECTIVENESS` | M7 | `implementedAt` | 90 j (interne) | calendar_days | interne | — |
| 152 | `M7_EMERGENCY_CHANGE_RETRO` | M7 | `emergency_implemented` | 2 jours ouvrables (interne) | business_days (civils par défaut) | interne | — |
| 153 | `M7_AUDIT_TRAIL_REVIEW` | M7 | Dernière revue | 30 j (fonctions à risque élevé), 90 j (autres) (interne ; PI 041-1 §9… | calendar_days | interne | — |
| 154 | `M7_ACCESS_REVIEW` | M7 | Dernière revue | 90 j (interne) | calendar_days | interne | — |
| 155 | `M7_RESTORE_TEST` | M7 | Dernier test | 90 j (trimestriel, `01_architecture.md` §7 ; règle unique, reprend `C… | calendar_days | interne | — |
| 156 | `M7_CONTINUITY_TEST` | M7 | Dernier test | 365 j (interne) | calendar_days | interne | — |
| 157 | `M7_SUPPLIER_REVIEW` | M7 | Dernière revue | 365 j (élevé) / 730 j (autres) (interne) | calendar_days | interne | — |
| 158 | `M7_PV_AGREEMENT_REVIEW` | M7 | Signature de l'entente | 24 mois (interne ; GUI-0102 : revue périodique) | months | interne | — |
| 159 | `M7_INSPECTOR_REQUEST` | M7 | `requestedAt` | ≤ 72 h (REQ-M7-033) ; cible même jour (interne) | hours | interne | — |
| 160 | `M7_INSPECTION_RESPONSE` | M7 | Réception de l'avis de fin | Délai de la lettre (à saisir) ; 15 j par défaut prudent (interne) | explicit | interne | — |
| 161 | `M7_PRIVACY_INCIDENT_ASSESS` | M7 | `awareAt` | 72 h pour évaluer le risque (interne ; la loi dit « avec diligence ») | hours | interne | — |
| 162 | `M7_PRIVACY_NOTICE` | M7 | Conclusion « préjudice sérieux » | 72 h (interne ; « avec diligence ») | hours | interne | — |
| 163 | `M7_INCIDENT_REGISTER_RETENTION` | M7 | `awareAt` | ≥ 5 ans ; destruction impossible avant | classe de conservation (INT-10) | interne | — |
| 164 | `M7_EFVP_BEFORE_GO_LIVE` | M7 | Changement ou système avec `personalInfo=true` | Avant la mise en production (bloquant) | barrière (non datée) | interne | — |
| 165 | `M7_EFVP_REVIEW` | M7 | Approbation de l'EFVP | 24 mois ou à chaque refonte (interne) | months | interne | — |
| 166 | `M7_QUALITY_RECORDS_INDEFINITE` | M7 | création de l'enregistrement | Conservation indéterminée avec revue (prudent, QO-64) en attendant la SOP de Biomed | classe de conservation (INT-10) | interne (DECISIONS_2026-11-29b) | — |
| 167 | `M4_SUPPLY_RETENTION_NO_PURGE` | M4 | création de l'enregistrement | Au moins le plus long de « DLU + 1 an » et « 2 ans » ; aucune purge automatique dans M4 (revue par M7) | classe de conservation (INT-10) | RAD C.02.021 à C.02.023 ; RSD art. 87 (décision 2026-11-29-m4-routes-ajoutees) | M4-071 |
| 168 | `M8_EXEC_MONTHLY_REPORT` | M8 | 1er du mois (rapport du mois précédent) | 7 jours civils (paramètre ; aligné sur `M5_MONTHLY_REPORT`) | calendar_days | interne (spec M8 v0.2 §6) | M8-009 |

---

## 3. Registre des événements

### 3.1 Préfixes (un préfixe = un seul module émetteur)

| Préfixe | Module | Schémas (`packages/contracts/src/events/…`) |
|---|---|---|
| `core` | M0 | `core.ts` |
| `icsr` | M1 | `m1/*` |
| `safety` | M2 | `m2.ts` |
| `literature` | M3 | `m3.ts` |
| `supply` | M4 (ex-`m4.*`) | `m4/*` |
| `homologation`, `regwatch` (ex-`veille.*`) | M5 | `m5/*` |
| `submission` | M6 | `submission.*` |
| `validation`, `quality`, `training`, `inspection`, `privacy`, `continuity` | M7 | `m7/*` |
| `stats` | M8 | `m8.ts` |

### 3.2 Règles
1. Nom : `préfixe.entité.verbe_passé`, en anglais, `snake_case`. Un module ne publie que sous ses préfixes (lint M0-59).
2. **Émetteur unique** : chaque nom a un seul émetteur (le module du préfixe). Un événement consommé doit exister ici.
3. **Déclaration des deux côtés** : l'émetteur déclare l'événement dans `manifest.events` ; chaque consommateur déclare son abonnement (`bus.subscribe('<module>.<usage>', …)`) dans son manifeste et dans le §8 de sa spec. La colonne 3 liste les abonnements déjà déclarés par les consommateurs ; la colonne 4 liste les consommateurs annoncés par l'émetteur mais pas encore déclarés chez eux : **le lot de contrats du consommateur ajoute l'abonnement** (M1-01, M2-02, M3-02, M4-00, M5-02, M6-02, M7-04) ou le retire par demande de contrat.
4. Un événement sans consommateur est un **événement de traçabilité** (projection M7, journal) ; il reste déclaré.
5. **M0 n'est abonné à aucun événement métier** (INT-11), hormis ceux de M0 §8.2 (`submission.transmission.sent`, `submission.receipt.confirmed`, `validation.release.approved`, `*.deleted`).
6. Charges utiles **sans PII** (identifiants, codes, dates, booléens) ; le consommateur lit le détail par l'API avec ses permissions. « voir l'API du module » = événement émis par un endpoint (§7 de la spec) ; charge utile minimale `{id, occurredAt, actorId}` + identifiants de l'entité.
7. Livraison au moins une fois (outbox) ; consommateurs idempotents (`ProcessedEvent`).

### 3.3 Événements

Synthèse (vérifiée par `lint:registry`) : **237 événements** en vigueur (+ 1 ligne ~~barrée~~, retirée) ; 148 ont au moins un consommateur, 89 sont de traçabilité ; 95 lignes portent des abonnements à ajouter (colonne 4).

| Événement | Émetteur | Consommateurs déclarés (§8 du consommateur) | Consommateurs annoncés par l'émetteur seulement : abonnement à ajouter au manifeste du consommateur | Charge utile (sans PII) |
|---|---|---|---|---|
| `continuity.plan.activated` | M7 | — | — | {activationId, level} |
| `continuity.plan.deactivated` | M7 | — | — | {activationId, level} |
| `core.audit.chain_verification_failed` | M0 | M7 | — | `{fromSeq, toSeq, firstBrokenSeq?}` |
| `core.audit.chain_verified` | M0 | — | M7 | `{fromSeq, toSeq, firstBrokenSeq?}` |
| `core.config.changed` | M0 | — | M7 | `{changeRequestId, targetKind, targetKey}` |
| `core.contracts.released` | M0 | — | — | `{version, changelogUrl, breaking: boolean}` |
| `core.deadline.escalated` | M0 | M6 | M7 | `{deadlineId, level}` |
| `core.deadline.met` | M0 | M7, M8 | — | `{deadlineId, rule, entity, dueAt, metAt?, lateByMinutes?}` |
| `core.deadline.missed` | M0 | M1, M2, M3, M4, M5, M7, M8 | — | `{deadlineId, rule, entity, dueAt, metAt?, lateByMinutes?}` |
| `core.deadline.reminder_sent` | M0 | M1, M6 | — | `{deadlineId, offsetLabel}` |
| `core.deadline.scheduled` | M0 | M8 | — | `{deadlineId, rule, entity, dueAt}` |
| `core.deadline.superseded` | M0 | M8 | M7 | `{deadlineId, rule, entity, dueAt, metAt?, lateByMinutes?}` |
| `core.deadline.waived` | M0 | M8 | M7 | `{deadlineId, rule, entity, dueAt, metAt?, lateByMinutes?}` |
| `core.document.created` | M0 | — | — | `{documentId, number, type, module, links: EntityRef[]}` |
| `core.document.legal_hold_changed` | M0 | — | M7 | `{holdId, documentIds, placed: boolean}` |
| `core.document.linked` | M0 | — | — | `{documentId, entity, role}` |
| `core.document_version.created` | M0 | — | — | `{documentId, versionId, version}` |
| `core.document_version.status_changed` | M0 | M7, M8 | M1, M2, M4, M6 | `{documentId, versionId, documentType, module, from, to, hashSha256?}` |
| `core.export.generated` | M0 | — | M7 | `{exportId, kind: 'docx'\|'pdfa'\|'zip'\|'audit'\|'access_report', fileSha256, destinationOrganizationId?}` |
| `core.import.batch_completed` | M0 | — | M7 | `{batchId, counts, transferRecordDocumentId}` |
| `core.import.item_confirmed` | M0 | — | M3, M5 | `{itemId, documentId, links}` |
| `core.inspection.closed` | M0 | — | M7 | `{sessionId, authority}` |
| `core.inspection.opened` | M0 | — | M7 | `{sessionId, authority}` |
| `core.person.regulatory_role_changed` | M0 | — | M4, M5 | `{personId, role, change: 'designated'\|'ended', effectiveDate}` |
| `core.presentation.din_status_changed` | M0 | M2, M3, M4, M8 | M5 | `{presentationId, din, from, to}` |
| `core.referential.updated` | M0 | M1 | M4, M5 | `{kind, id, changedPaths}` |
| `core.retention.disposal_executed` | M0 | — | M7 | `{disposalId, documentIds, certificateDocumentId}` |
| `core.security.privacy_incident_suspected` | M0 | — | M7 | `{signal: 'mass_unmask'\|'mass_export'\|'failed_logins'\|'off_hours_access', userId?, count, windowMinutes}` |
| `core.signature.applied` | M0 | M2, M5, M8 | M1, M4, M6 | `{signatureId, target: {kind, id}, meaning, signerUserId, signedAt, signedHash}` |
| `core.signature.invalidated` | M0 | — | — | `{documentVersionId, count, reason}` |
| `core.system.incident_detected` | M0 | — | M7 | `{component, severity, correlationId}` |
| `core.task.assigned` | M0 | — | — | `{taskId, type, entity, assigneeUserId?, assigneeRole?}` |
| `core.task.completed` | M0 | — | — | `{taskId, type, entity, assigneeUserId?, assigneeRole?}` |
| `core.user.deactivated` | M0 | — | — | `{userId, reason}` |
| `core.user.esign_declaration_accepted` | M0 | — | M7 | `{userId, declarationVersion}` |
| `core.user.logged_in` | M0 | — | — | `{userId, sessionId, mfa: boolean}` |
| `core.user.provisioned` | M0 | — | M7 | `{userId, isServiceAccount}` |
| `core.user.role_granted` | M0 | M7 | M4 | `{assignmentId, userId, roleCode, scope?, approvedBy?}` |
| `core.user.role_requested` | M0 | — | M4, M7 | `{assignmentId, userId, roleCode, scope?, approvedBy?}` |
| `core.user.role_revoked` | M0 | M7 | M4 | `{assignmentId, userId, roleCode, scope?, approvedBy?}` |
| `homologation.authority_question.answered` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `homologation.authorization.created` | M5 | — | — | `authorizationId, subtype, productIds[], presentationIds[], scenario` |
| `homologation.authorization.issued` | M5 | — | M1, M4 | `authorizationId, subtype, number (DIN ou licence), issuedAt, expiresAt?` |
| `homologation.authorization.refused` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `homologation.authorization.status_changed` | M5 | M4, M8 | M6, M7 | `authorizationId, from, to, at, dossierNumber?` |
| `homologation.authorization.updated` | M5 | — | — | `authorizationId, subtype, productIds[], presentationIds[], scenario` |
| `homologation.baseline.created` | M5 | — | M7 | `baselineId, scenario, version` |
| `homologation.baseline.frozen` | M5 | — | M7 | `baselineId, scenario, version` |
| `homologation.labelling.updated` | M5 | M1 | M2 | `productId, presentationIds[], documentVersionId, effectiveFrom, trigger (licensor_update\|safety_action)` : monographie ou étiquette Biomed approuvée… |
| `homologation.licensor_deal.stage_changed` | M5 | — | — | `dealId, productId, from, to` (sans conditions financières) |
| `homologation.milestone.completed` | M5 | M8 | — | `milestoneId, actualEndDate` |
| `homologation.milestone.slipped` | M5 | M8 | — | `milestoneId, planCode, baselineDate, oldForecast, newForecast, varianceDays, critical, wave` |
| `homologation.npv.recalculated` | M5 | — | — | `runId, baseNpv, deltaVsReference, trigger` |
| `homologation.reference.activated` | M5 | — | — | `kind (fee |
| `homologation.reference.proposed` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `homologation.report.approved` | M5 | M8 | M7 | `reportId, period, documentVersionId` |
| `homologation.report.distributed` | M5 | — | M7 | `reportId, period, documentVersionId` |
| `homologation.report.drafted` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `homologation.standard_clock.changed` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `homologation.standard_clock.exceeded` | M5 | M8 | M7 | `authorizationId, standardCode, dueAt, daysOver` |
| `icsr.case.created` | M1 | M2, M3, M4, M8 | — | `{caseId, caseNumber, productIds[], day0At, isControlledSubstance, sourceRef?: EntityRef}` (`sourceRef` = issue M3 ou plainte M4) |
| `icsr.case.duplicate_confirmed` | M1 | — | M2 | `{masterCaseId, duplicateCaseId}` |
| `icsr.case.followup_received` | M1 | — | — | `{caseId, versionNo, significantNewInfo, day0At?}` |
| `icsr.case.nullification_requested` | M1 | — | M2 | `{caseId, masterCaseId?, reasonCode}` |
| `icsr.case.nullified` | M1 | M2, M3, M8 | — | `{caseId, masterCaseId?, reasonCode}` |
| `icsr.case.quality_issue_flagged` | M1 | M4 | — | `{caseId, productPresentationId, batchLot, situation: counterfeit\|quality_defect\|expired_product}` |
| `icsr.case.special_situation_flagged` | M1 | M4, M8 | M2 | `{caseId?, intakeId, intakeReceivedAt, awarenessPartyOrgId, situations[], substanceIds[], rsdSchedules[], batchLots[]}` (`caseId` absent pour une inf… |
| `icsr.case.status_changed` | M1 | — | M7 | `{caseId, versionNo, from?, to?, changedSections?}` |
| `icsr.case.submitted` | M1 | M7, M8 | M2 | `{caseId, versionNo, messageId, submissionId, sentAt, ruleCode, dueAt}` |
| `icsr.case.triaged` | M1 | M8 | M2 | `{caseId, versionNo, isSerious, isUnexpected, isDomestic, ruleCodes[]}` |
| `icsr.case.updated` | M1 | — | M7 | `{caseId, versionNo, from?, to?, changedSections?}` |
| `icsr.case.version_created` | M1 | — | M7 | `{caseId, versionNo, from?, to?, changedSections?}` |
| `icsr.case.version_locked` | M1 | M2 | M7 | `{caseId, versionNo, snapshotSha256, meddraVersion, productIds[], ptCodes[]}` |
| ~~`icsr.config.flag_changed`~~ | M1 | — | — | retiré (INT-15) : remplacé par `core.config.changed` (M0), les flags M1 étant gérés par M0 |
| `icsr.followup.closed` | M1 | — | — | `{caseId, attemptNo, status}` |
| `icsr.followup.requested` | M1 | — | — | `{caseId, attemptNo, status}` |
| `icsr.intake.excluded` | M1 | — | M7 | `{intakeId, exclusionCriterion}` |
| `icsr.intake.received` | M1 | — | — | `{intakeId, channel, receivedAt, awarenessPartyOrgId}` |
| `icsr.intake.validated` | M1 | — | — | `{intakeId, day0At}` |
| `icsr.meddra_version.activated` | M1 | — | M2, M3 | `{version, previousVersion}` |
| `icsr.message.acknowledged` | M1 | M8 | M2 | `{messageId, batchCode, messageCode, receiverLocalNo?}` |
| `icsr.message.generated` | M1 | — | M7 | `{messageId, caseId, format, profile, errorCount}` |
| `icsr.message.rejected` | M1 | M7, M8 | — | `{messageId, batchCode, messageCode, errorCount}` |
| `icsr.message.submission_requested` | M1 | — | M7 | `{messageId, caseId, destination, attachmentId, sha256, submissionId}` |
| `icsr.message.validated` | M1 | — | M7 | `{messageId, caseId, format, profile, errorCount}` |
| `icsr.message.validation_failed` | M1 | — | M7 | `{messageId, caseId, format, profile, errorCount}` |
| `icsr.partner_exchange.sent` | M1 | — | — | `{caseId, partnerId, direction, dueAt, exchangedAt}` |
| `icsr.reconciliation.completed` | M1 | — | M7 | `{partnerId, period, discrepancyCount}` |
| `icsr.rsi.activated` | M1 | — | M2 | `{productId, rsiId, effectiveFrom}` |
| `inspection.observation.recorded` | M7 | — | — | {inspectionId, riskLevel, category} |
| `inspection.session.revoked` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `inspection.session.started` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `literature.article.screened` | M3 | M8 | — | `{articleId, substanceId, level, decision}` |
| `literature.asr_finding.recorded` | M3 | M2 | — | `{outcomeId, articleId, substanceId, type, summary, citation, publicationDate}` |
| `literature.case.handed_off` | M3 | M8 | M7 | `{outcomeId, m1CaseId}` |
| `literature.case.identified` | M3 | — | — | `{outcomeId, articleId, substanceId, day0, day0Basis, presumedOwnProduct}` |
| `literature.period_summary.ready` | M3 | — | M2 | `{substanceId, from, to, coverageOk, documentVersionId}` |
| `literature.run.completed` | M3 | M7, M8 | M2 | `{runId, strategyId, sourceCode, windowFrom, windowTo, reportedCount, retrievedCount, newCount, searchRecordId}` |
| `literature.run.failed` | M3 | M8 | — | `{runId, strategyId, sourceCode, attempts, error}` (sans donnée personnelle) |
| `literature.signal_candidate.raised` | M3 | M2 | — | `{outcomeId, articleId, substanceId, meddraPtCode?, summary, citation}` |
| `literature.strategy.approved` | M3 | M8 | M7 | `{strategyId, substanceId, version, effectiveFrom, frequencyDays}` |
| `privacy.efvp.approved` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `privacy.incident.reported` | M7 | — | — | {incidentId} |
| `privacy.incident.serious_harm_assessed` | M7 | — | — | {incidentId} |
| `quality.audit.finding_created` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `quality.capa.closed` | M7 | M8 | — | voir l'API du module (§7) ; identifiants seulement |
| `quality.capa.due_soon` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `quality.change.status_changed` | M7 | — | — | {changeId, from, to} |
| `quality.deviation.opened` | M7 | M8 | — | {deviationId, source} |
| `quality.sop.effective` | M7 | M8 | — | {sopId, versionId, effectiveDate} |
| `regwatch.alert.raised` | M5 | — | — | `alertId, type, severity, entityRef, decision?` |
| `regwatch.alert.triaged` | M5 | — | — | `alertId, type, severity, entityRef, decision?` |
| `regwatch.cv_extract.loaded` | M5 | M1, M2 | — | `runId, coverageTo, objectKey` |
| `regwatch.external_product.changed` | M5 | — | M2, M4 | `drugCode, din, field, oldValue, newValue, matchedRole` |
| `regwatch.ingestion.completed` | M5 | — | M7 | `runId, sourceCode, status, itemsNew, itemsChanged, error?` |
| `regwatch.ingestion.failed` | M5 | — | M7 | `runId, sourceCode, status, itemsNew, itemsChanged, error?` |
| `regwatch.ingestion.started` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `regwatch.legacy_import.completed` | M5 | — | M7 | `importId, filePath, counts` |
| `regwatch.recall.detected` | M5 | M4 | M1 | `nid, recallClass, product, matchedRole` |
| `regwatch.regchange.assessed` | M5 | — | M1, M4, M6, M7 | `itemId, impact, affectedModules[], effectiveDate?, commentDeadline?` |
| `regwatch.regchange.closed` | M5 | — | M1, M4, M7 | `itemId, impact, affectedModules[], effectiveDate?, commentDeadline?` |
| `regwatch.regchange.detected` | M5 | — | M1, M4, M7 | `itemId, impact, affectedModules[], effectiveDate?, commentDeadline?` |
| `regwatch.regchange.screened` | M5 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `regwatch.search.recorded` | M5 | — | M7 | `searchRecordId, sourceDetail, performedBy` |
| `regwatch.shortage.detected` | M5 | M4 | — | `reportId, kind, din, status, matchedRole` |
| `safety.detection.completed` | M2 | — | — | `{runId, ruleId, substanceId, candidates}` |
| `safety.foreign_action.detected` | M2 | M8 | — | `{foreignActionId, authorityCode, substanceId, awarenessAt, dueAt}` |
| `safety.foreign_action.follow_up_sent` | M2 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `safety.foreign_action.notified` | M2 | M7, M8 | — | `{foreignActionId, submissionId, submittedAt, withinDeadline}` |
| `safety.foreign_action.triaged` | M2 | M4 | — | `{foreignActionId, applicability, gmpOrQuality}` |
| `safety.foreign_watch.completed` | M2 | — | M7 | `{runId, authorityCode, status, itemsMatched}` |
| `safety.hc_request.received` | M2 | — | M5 | `{hcRequestId, type, legalBasis, dueAt, dueIsProvisional}` |
| `safety.inspection_package.generated` | M2 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `safety.report.compiled` | M2 | — | M7 | `{reportId, snapshotId, intervalCaseCount, sha256}` |
| `safety.report.data_locked` | M2 | M3 | — | `{reportId, substanceId, periodStart, periodEnd, lockedAt}` |
| `safety.report.final` | M2 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `safety.report.finalized` | M2 | M8 | M7 | `{reportId, documentVersionId, sigChangeConclusion}` |
| `safety.report.scheduled` | M2 | — | — | `{reportId, substanceId, periodStart, periodEnd, dlp}` |
| `safety.report.submission_requested` | M2 | — | M7 | `{reportId, hcRequestId, documentVersionIds[], submissionId}` |
| `safety.risk_communication.disseminated` | M2 | M8 | M4, M5 | `{riskCommId, disseminatedAt, distributionDueAt}` |
| `safety.risk_communication.distribution_reported` | M2 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `safety.rmp.accepted` | M2 | — | M5 | `{rmpId, versionLabel, submissionId?}` |
| `safety.rmp.submitted` | M2 | — | M5 | `{rmpId, versionLabel, submissionId?}` |
| `safety.rmp_commitment.completed` | M2 | M8 | — | `{commitmentId, rmpId, kind, dueAt}` |
| `safety.rmp_commitment.overdue` | M2 | M8 | — | `{commitmentId, rmpId, kind, dueAt}` |
| `safety.signal.assessed` | M2 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `safety.signal.closed` | M2 | M8 | M7 | `{signalId, conclusion?, reason?}` |
| `safety.signal.decided` | M2 | — | M4, M5 | `{signalId, conclusion, actions[{type, dueAt}]}` |
| `safety.signal.detected` | M2 | M8 | — | `{signalId, substanceId, sourceType, sourceRefs}` |
| `safety.signal.not_validated` | M2 | — | M3, M5 | `{signalId, priority?, rationale}` |
| `safety.signal.reopened` | M2 | M8 | M7 | `{signalId, conclusion?, reason?}` |
| `safety.signal.validated` | M2 | M3, M8 | M5 | `{signalId, priority?, rationale}` |
| `safety.significant_change.concluded` | M2 | — | M5 | `{noticeId, substanceId, origin, conclusionAt, dueAt}` |
| `safety.significant_change.notified` | M2 | — | M7 | `{noticeId, submissionId, submittedAt}` |
| `stats.exec_report.approved` | M8 | M7 | — | `{reportId, periodMonth, snapshotId}` |
| `stats.exec_report.distributed` | M8 | M7 | — | `{reportId, periodMonth}` |
| `stats.export.generated` | M8 | M7 | — | `{exportId, format, audience, smallCellApplied, fileSha256}` |
| `stats.metric_definition.approved` | M8 | M7 | — | `{code, version, hashSha256}` |
| `stats.snapshot.frozen` | M8 | M7 | — | `{snapshotId, number, asOf, hashSha256}` |
| `stats.snapshot.signed` | M8 | M7 | — | `{snapshotId, number, signatureId}` |
| `stats.snapshot.superseded` | M8 | M7 | — | `{snapshotId, supersededById}` |
| `submission.ack.received` | M6 | M8 | — | `{ackId, type, transmissionId?, messageId?, coreId?, officialTimestamp?}` |
| `submission.certificate.expiring` | M6 | — | — | `{certificateId, notAfter, daysLeft}` |
| `submission.certificate.registered` | M6 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `submission.channel.mode_changed` | M6 | — | — | `{channel, authority?, outageId?, mode?}` |
| `submission.channel.outage_closed` | M6 | — | — | `{channel, authority?, outageId?, mode?}` |
| `submission.channel.outage_declared` | M6 | M7 | — | `{channel, authority?, outageId?, mode?}` |
| `submission.company_profile.updated` | M6 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `submission.contact.changed` | M6 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `submission.dossier.created` | M6 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `submission.dossier_id.requested` | M6 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `submission.e2b.ack_received` | M6 | M1 | — | `{submissionId, icsrMessageId, ackCode, ackFileId, ackId?, hcOfficialReceiptAt?}` (pas de PII) : consommé par M1 ; contenu par `GET /api/v1/m6/acks/{ackId}/content` (décision 2026-11-29b) |
| `submission.enrollment.status_changed` | M6 | — | — | `{kind, environment, status}` |
| `submission.hc.validation_rejected` | M6 | M2, M8 | — | `{submissionId, transmissionId, reportAckId}` |
| `submission.package.assembled` | M6 | — | — | `{packageId, submissionId, packageVersion, errorCount?, warningCount?, archiveSha256?}` |
| `submission.package.signed` | M6 | — | — | `{packageId, submissionId, packageVersion, errorCount?, warningCount?, archiveSha256?}` |
| `submission.package.validated` | M6 | — | — | `{packageId, submissionId, packageVersion, errorCount?, warningCount?, archiveSha256?}` |
| `submission.package.validation_failed` | M6 | — | — | `{packageId, submissionId, packageVersion, errorCount?, warningCount?, archiveSha256?}` |
| `submission.receipt.confirmed` | M6 | M0, M1, M2, M4, M5, M7, M8 | — | `{submissionId, transmissionId, sourceModule, sourceRef, deadlineId?, hcOfficialReceiptAt, deemedReceiptDate, channel}` : le **module propriétaire** … |
| `submission.reconciliation.reviewed` | M6 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `submission.request.received` | M6 | — | — | `{submissionId, authority, sourceModule, sourceRef, deadlineId?}` |
| `submission.transmission.cancelled` | M6 | — | — | `{transmissionId, submissionId, channel, mode, environment, attempt, sentAt?, errorCode?}` |
| `submission.transmission.failed` | M6 | M1, M4 | — | `{transmissionId, submissionId, channel, mode, environment, attempt, sentAt?, errorCode?}` |
| `submission.transmission.fallback_started` | M6 | — | — | `{transmissionId, submissionId, channel, mode, environment, attempt, sentAt?, errorCode?}` |
| `submission.transmission.queued` | M6 | — | — | `{transmissionId, submissionId, channel, mode, environment, attempt, sentAt?, errorCode?}` |
| `submission.transmission.sent` | M6 | M0, M1, M2, M4, M5, M8 | — | `{transmissionId, submissionId, channel, mode, environment, attempt, sentAt?, errorCode?}` |
| `supply.authority_request.received` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.complaint.adverse_event_detected` | M4 | M1, M2 | — | `{complaintId, number, receivedAt (jour 0 M1), productPresentationId, lotId?}` |
| `supply.complaint.closed` | M4 | M8 | M7 | `{complaintId, capaRef?}` |
| `supply.complaint.licensor_notified` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.complaint.received` | M4 | M8 | — | `{complaintId, number, receivedAt, productPresentationId, lotId?}` |
| `supply.complaint.triaged` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.destruction.authorized` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.destruction.recorded` | M4 | — | — | `{destructionId, lines:[{lotId, qtyUnits}]}` |
| `supply.destruction.requested` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.discontinuation.decided` | M4 | M8 | M5 | `{discontinuationId, productPresentationId, discontinuationDate}` |
| `supply.discontinuation.minister_notified` | M4 | — | M5 | `{discontinuationId, productPresentationId, discontinuationDate}` |
| `supply.discontinuation.posted` | M4 | — | M5 | `{discontinuationId, productPresentationId, discontinuationDate}` |
| `supply.hha.decided` | M4 | — | M2 | `{hhaId, decision, proposedClass?, decidedAt}` |
| `supply.import.batch_accepted` | M4 | M8 | — | `{batchId, kind, periodStart, periodEnd, periodClosed, facilityLicenceId?}` |
| `supply.import.batch_received` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.recall.closed` | M4 | M8 | M5, M7 | `{recallId, at}` |
| `supply.recall.consignee_updated` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.recall.decided` | M4 | M5, M8 | M2 | `{recallId, number, recallClass, decisionAt, lotIds[], productPresentationIds[], causesShortage}` |
| `supply.recall.ended` | M4 | — | M5, M7 | `{recallId, at}` |
| `supply.recall.hc_report_prepared` | M4 | — | M7 | `{recallId, reportType, documentVersionId, deadlineId, submissionId}` |
| `supply.recall.launched` | M4 | — | M5, M7 | `{recallId, at}` |
| `supply.register.exported` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.return.authorized` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.return.disposed` | M4 | — | — | `{returnId, disposition}` |
| `supply.return.received` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.rsd_count.signed` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.rsd_incident.closed` | M4 | M8 | M7 | `{incidentId, type, facilityLicenceId, knowledgeAt}` |
| `supply.rsd_incident.detected` | M4 | M1, M8 | M7 | `{incidentId, type, facilityLicenceId, knowledgeAt}` |
| `supply.rsd_incident.police_reported` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.rsd_incident.qualified` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.rsd_incident.reported` | M4 | — | M7 | `{incidentId, type, facilityLicenceId, knowledgeAt}` |
| `supply.rsd_monthly_report.generated` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.rsd_monthly_report.submitted` | M4 | M7, M8 | — | `{reportId, period, version, isNil, isFinal}` |
| `supply.shortage.confirmed` | M4 | M8 | M5 | `{shortageId, productPresentationId, rule, status, at}` |
| `supply.shortage.dismissed` | M4 | — | M5 | `{shortageId, productPresentationId, rule, status, at}` |
| `supply.shortage.posted` | M4 | M5 | — | `{shortageId, productPresentationId, rule, status, at}` |
| `supply.shortage.resolved` | M4 | M8 | M5 | `{shortageId, productPresentationId, rule, status, at}` |
| `supply.shortage.update_required` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `supply.shortage.updated` | M4 | — | M5 | `{shortageId, productPresentationId, rule, status, at}` |
| `supply.written_order.signed` | M4 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `training.assignment.completed` | M7 | M8 | — | {userId, sopVersionId} |
| `training.assignment.created` | M7 | M8 | — | {userId, sopVersionId} |
| `training.assignment.overdue` | M7 | M8 | — | {userId, sopVersionId} |
| `training.matrix.updated` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `validation.connector.qualified` | M7 | M6 | — | {channel, authority, environment, validationRecordId} |
| `validation.periodic_review.completed` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `validation.release.approved` | M7 | M0 | — | {releaseId, version, vsrVersionId} |
| `validation.release.created` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `validation.requirement.changed` | M7 | — | — | {code, change: added\|changed\|withdrawn, specGitBlob} |
| `validation.system.updated` | M7 | — | — | voir l'API du module (§7) ; identifiants seulement |
| `validation.tests.ingested` | M7 | M8 | — | {commitSha, count, failed} |
| `validation.traceability.generated` | M7 | M8 | — | {releaseId, stats} |

---

## 4. Index des exigences (REQ) par module

Format `REQ-M<n>-NNN`, défini une seule fois dans le §2 de la spec du module ; vérifié le 2026-11-28 : aucun identifiant en double, aucune référence à un REQ inexistant dans le guide. « Confirmé partiel » = exigence confirmée, mais un paramètre (délai, fréquence, applicabilité) reste à confirmer.

| Module | Nombre | Plage | Numéros non attribués | Confirmé | Confirmé partiel | À confirmer / exigence interne |
|---|---|---|---|---|---|---|
| M0 Socle | 66 | REQ-M0-001 à 066 | — | 57 | 5 | 4 |
| M1 ICSR | 43 | REQ-M1-001 à 043 | — | 35 | 6 | 2 |
| M2 Rapports et signaux | 36 | REQ-M2-001 à 036 | — | 32 | 4 | 0 |
| M3 Littérature | 23 | REQ-M3-001 à 023 | — | 21 | 1 | 1 |
| M4 Rappels, pénuries, RSD | 61 | REQ-M4-001 à 071 | 036-039, 064-069 (réservés par sous-section ; ne pas réutiliser) | 53 | 6 | 2 |
| M5 Homologations | 28 | REQ-M5-001 à 028 | — | 18 | 7 | 3 |
| M6 Soumissions | 37 | REQ-M6-001 à 037 | — | 28 | 4 | 5 |
| M7 Qualité et validation | 42 | REQ-M7-001 à 042 | — | 42 | 0 | 0 |
| M8 Statistiques | 12 | REQ-M8-001 à 012 | — | 0 | 0 | 12 (9 héritées, 3 internes) |
| **Total** | **348** | | | **286** | **33** | **29** |

Règles : un REQ n'est jamais renuméroté ; un REQ retiré est marqué `retiré` (la matrice M7 le garde) ; tout test d'acceptation porte au moins une étiquette `@REQ-…` ; la barrière CI de M7 (M7-07) échoue si un REQ `confirmé` n'a aucun test.

---

## 5. Rôles et matrice globale

### 5.1 Rôles RBAC (11)

| Rôle | Privilégié (2e approbation) | Nature | Source |
|---|---|---|---|
| `admin_system` | oui | Technique : comptes, configuration proposée, exploitation ; aucune saisie métier, aucune signature, aucun démasquage | `01` §6 |
| `pv_head` | oui | Responsable de la PV (et son suppléant désigné) | `01` §6 |
| `pv_specialist` | non | Saisie et traitement PV | `01` §6 |
| `medical_reviewer` | non | Revue médicale ; PSQ si désignation `qhp` | `01` §6 |
| `qp_rsd` | oui | RQ / RQS au sens du RSD | `01` §6 |
| `qa` | oui | Assurance qualité | `01` §6 |
| `regulatory_affairs` | non | Affaires réglementaires | `01` §6 |
| `read_only_auditor` | non (compte nominatif ≤ 30 j) | Inspecteur : lecture et audit, sans PII sauf démasquage approuvé | `01` §6 |
| `employee` | non (automatique) | Rôle de base de tout compte humain actif | INT-13 |
| `privacy_officer` | oui | Responsable Loi 25 ou délégué | DC-M7-01 |
| `executive_reader` | non | Direction : tableaux de bord et rapports approuvés, lecture seule | CR-M5-03 |

Les comptes de service n'ont que des permissions techniques nominatives et **ne signent jamais**. Les désignations réglementaires (`rp`, `qp`, `aqp`, `pv_head`, `pv_head_alternate`, `qa_head`, `privacy_officer`, `qhp`) sont des `PersonRegulatoryRole` exigées par les politiques ABAC (ex. signature PSQ, rapport mensuel RSD, témoins de destruction).

### 5.2 Matrice globale rôle × module (synthèse ; le détail fait foi dans le §4 de chaque spec)

Légende : **L** lire · **É** créer ou modifier · **S** signer (signification) · **T** transmettre (via M6) · **A** administrer (technique) · — aucun accès. PII masquées par défaut pour tous.

| Rôle | M0 Socle | M1 ICSR | M2 Rapports, signaux | M3 Littérature | M4 Rappels, pénuries, RSD | M5 Homologations | M6 Soumissions | M7 Qualité, Loi 25 |
|---|---|---|---|---|---|---|---|---|
| `admin_system` | A (comptes, flags proposés, système, sauvegardes) | A (chargement MedDRA) | A (autorités étrangères) | A (sources, clés API) | A (comptes d'import, paramètres) | A (connecteurs) | A (canaux, certificats) | É (inventaire, OQ, IQ) |
| `pv_head` | É ; S `approved` (docs PV) ; dérogation d'échéance ; démasquage | É ; S `reviewed`/`approved`/`submitted` ; annulation | É ; S `approved` (RSA, signaux, avis 72 h) ; T | É ; S `approved` (stratégies) ; PSQ | L ; S `reviewed` (ERS, dérogation de rappel) | L ; triage des alertes PV et rappels | É ; S `submitted` (PV) ; T ; repli | É ; approuve changements PV ; inspections |
| `pv_specialist` | É (docs) | É (réception, saisie, codage, suivis) | É (compilation, triage, mesures étrangères) | É (stratégies, tri L1/L2) | É (plaintes, triage) | L ; recherche manuelle | É (assembler, envoyer) | É (déviation) ; PQ |
| `medical_reviewer` | É ; S `reviewed` | É ; S `reviewed` (revue médicale) | É ; S PSQ (`reviewed`) | É ; S PSQ | É ; S `reviewed` (ERS) | L | L | PQ |
| `qp_rsd` | É (substances, personnes RSD) ; S ; dérogation (règles RSD) | L (cas « substance désignée ») | L ; É (signal RSD) | L | É ; S `authored`/`submitted`/`witnessed` ; T (incidents, rapport mensuel, destructions, retours, commandes écrites) | É (permis RSD) ; S (rapport mensuel, à confirmer) | É ; S `submitted` (BSC) ; T | É ; approuve changements RSD ; continuité |
| `qa` | É ; S `approved` ; audit ; dérogation ; transferts hors Québec | L | L ; paquet d'inspection | L ; contrôle qualité | É ; S `approved` (plaintes, ERS, rappels, retours) ; T | S `reviewed` (changement `critical`) ; vérification 2e personne | approuve le mode direct ; rapprochement | É ; S `approved` (VSR, CAPA, déviations) ; EFVP |
| `regulatory_affairs` | É (référentiels, gabarits) | L | É (demandes SC, PGR, CRPS) ; T | L ; licences | É ; S ; T (pénuries, cessations, HPS, rappels) | É ; S `authored`/`approved` (plan de référence, rapport mensuel) | É ; S `submitted` (RA) ; T | É (PNF RA) ; PQ |
| `read_only_auditor` | L sauf `restricted_pii` ; audit ; exports d'inspection | L | L | L | L | L (audit) | L | L (mode inspecteur M0) |
| `employee` | session, tâches, notifications | É (formulaire interne d'EI, sans voir le cas) | — | — | — | — | — | É (changement, déviation, incident Loi 25, formation personnelle) |
| `privacy_officer` | É (autorisations de transfert) ; démasquage (enquête) ; audit (incidents) | — | — | — | — | — | L | É ; S (EFVP, incidents, registre, avis CAI) |
| `executive_reader` | L (accueil, recherche limitée aux documents signés `internal`) | L (tableau de conformité) | L (tableaux de bord) | L (indicateurs) | L (tableau E1) | L (tableau, rapport mensuel approuvé) | L (tableau) | L (tableau GUI-0063) |

---

## 6. Corrections d'intégration effectuées le 2026-11-28

Toutes les corrections sont ciblées (pas de réécriture de module). Les scripts utilisés (renommages par liste fermée, frontières de mots) ont été vérifiés : aucune référence à un REQ, un `RULE_CODE` ou un événement inexistant ne subsiste dans les specs.

| # | Correction | Fichiers |
|---|---|---|
| C-01 | **Préfixes des `RULE_CODE`** : 17 codes M1 (`HC_*`, `PARTNER_*`, `INT_*`, `MEDDRA_UPVERSION`) → `M1_…` ; `M4_RSD_ALERT_IMMEDIATE` (règle de M1 au préfixe de M4) → `M1_RSD_ALERT_TO_M4` ; 23 codes M2 `HC_*` → `M2_HC_…` ; 11 codes M3 `LIT_*` → `M3_LIT_…` ; 43 codes M4 → `M4_…` ; `HC_CLOCK_<code>` → `M5_HC_CLOCK_<code>` ; exemple `HC_SERIOUS_ADR_15D` (code inexistant) → `M1_HC_SERIOUS_DOMESTIC_ADR_15D` | tous les fichiers |
| C-02 | Règle M1 redéclarée dans M3 §6 → ligne de renvoi, non déclarée par M3 | M3 |
| C-03 | **Règles en double** : `CORE_BACKUP_RESTORE_TEST`/`M7_RESTORE_TEST` (90/92 j → 90 j, M7) ; `CORE_ACCESS_REVIEW`/`M7_ACCESS_REVIEW` (180/90 j → 90 j, M7) ; `CORE_AUDIT_TRAIL_REVIEW` et `CORE_SYSTEM_PERIODIC_EVALUATION` → M7 ; `M7_SOP_REVIEW` → `CORE_DOC_PERIODIC_REVIEW` ; `M4_HPS_PASSWORD_ROTATION_90D` → `M6_SHORTAGES_PASSWORD` | M0, M4, M7 |
| C-04 | Codes de conservation marqués « classe de conservation, pas une échéance » (INT-10) | M1, M2, M3, M7 |
| C-05 | **Préfixes d'événements** : `m4.*` → `supply.*` (40 noms) ; `veille.*` → `regwatch.*` (15 noms) | M4, M5, M6, M7 |
| C-06 | **Consommateurs pointant vers des événements inexistants**, renommés vers l'événement réel de l'émetteur : `gateway.submission.sent/failed` → `submission.transmission.sent/failed` ; `gateway.ack.received` → `submission.e2b.ack_received` ; `deadlines.deadline.*`, `deadline.deadline.*`, `m0.deadline.missed` → `core.deadline.*` ; `core.product_presentation.updated` → `core.referential.updated` ; `regulatory.presentation.status_changed`, `m5.din_status.changed` → `core.presentation.din_status_changed` ; `document.version.signed` → `core.signature.applied` ; `submission.submission.*`, `m6.submission.*` → `submission.transmission.*` / `submission.receipt.confirmed` / `submission.hc.validation_rejected` ; `quality.complaint.*` → `supply.complaint.adverse_event_detected` ; `m2.foreign_action.recorded` → `safety.foreign_action.triaged` ; `m4.shortage.reported`/`m4.recall.opened` → `supply.shortage.posted`/`supply.recall.decided` ; `m5.authorization.expired` → `homologation.authorization.status_changed` ; `icsr.case.ack_rejected` → `icsr.message.rejected` ; `literature.search.completed` → `literature.run.completed` ; `audit.chain.verification_failed` → `core.audit.chain_verification_failed` ; `auth.access.*` → `core.user.role_granted/role_revoked` ; `documents.version.approved` → `core.document_version.status_changed` (+ `documentType` dans la charge utile) ; `psur.*`, `signal.*`, `recall.*`, `shortage.*`, `rsd.loss_theft.*` (M7) → `safety.*`, `supply.*` | M0, M1, M2, M3, M4, M5, M6, M7 |
| C-07 | **Table « Consommés » de M6 réécrite** : 7 événements amont inexistants supprimés au profit de l'API (INT-02) ; `deadline.deadline.due_soon` (inexistant) → `core.deadline.escalated`/`reminder_sent` ; état E2B rejeté → `submission.e2b.ack_received` | M6 |
| C-08 | **M1** : consommateur `literature.article.icsr_candidate_identified` retiré (API, INT-06) ; `icsr.config.flag_changed` retiré (INT-15) ; événements émis par l'API mais non déclarés ajoutés (`icsr.case.updated`, `version_created`, `status_changed`) ; charges utiles : `sourceRef` dans `icsr.case.created`, `intakeId` et `intakeReceivedAt` dans `special_situation_flagged` ; consommateurs ajoutés (`supply.rsd_incident.detected`, `regwatch.cv_extract.loaded`) | M1 |
| C-09 | **M4** : consommateurs ajoutés (`icsr.case.special_situation_flagged`, `icsr.case.quality_issue_flagged`, `regwatch.shortage.detected`, `regwatch.recall.detected`) ; état `not_applicable` des incidents RSD (INT-05) | M4 |
| C-10 | **M2** : `icsr.case.updated` (non publié) → `icsr.case.version_locked` ; endpoint inexistant `/api/v1/m5/presentations/:id` → M0 référentiels + M5 `/products/:id/registration` ; preuves des règles de transmission → `submission.receipt.confirmed` (INT-03) ; `SearchRecord` source `foreign_authority` | M2 |
| C-11 | **M5** : nouvel événement `homologation.labelling.updated` (M1 consommait `regulatory.product_monograph.updated`, inexistant) ; propriétaire unique de `M5_RSD_IMPORT_DECLARATION_15D` | M5 |
| C-12 | **Endpoints en double** : `PUT /m1/config/flags/{key}` (→ M0 `/config-changes`) ; `POST /m1/acks/import` manuel (→ M6 `/acknowledgements/import`, M1 consomme l'événement) ; `POST /m7/inspector/unmask` (→ M0 `/pii/unmask`) ; sessions inspecteur M7 (→ M0 `/inspection-sessions`) ; lecture de l'API HPS (M4-13 → M5-17) ; téléchargement de l'extrait Canada Vigilance (M1-16 → M5-18) | M1, M4, M7 |
| C-13 | **Entrées de signature** unifiées (`EsignProof`) : M1 (4 endpoints + `sign-challenge` ajouté), M2, M3, M4 (10), M5, M6 | M1 à M6 |
| C-14 | `Person.roles_regulatory` (champ remplacé par `PersonRegulatoryRole`) → désignation active ; « S (témoin) » → `witnessed` | M4 |
| C-15 | M6-22 écrivait dans `packages/deadlines` (paquet de M0) → `packages/contracts/src/deadlines/m6.ts` ; `M6BusinessDay` retiré (INT-09) | M6 |
| C-16 | `Submission.status` : chaîne libre → énumération ; clôture M6 et preuve d'échéance alignées sur INT-03 | M0, M6, `02` |
| C-17 | « Tout employé » → `employee` ; `privacy_officer` « proposé » → accepté | M1, M7 |
| C-18 | **Estimations** : M0 « ≈ 102 » (somme réelle 100,5 pour 58 lots) → 102 avec M0-59 (+1) et M0-06 (+0,5) ; M1 « ≈ 66 » (somme réelle 65) → 67,5 avec M1-32 (+1) et M1-38 (+1,5) ; M4 « 51 » → 57 (somme réelle) ; M4-13 3 → 2,5 et M4-14 2,5 → 3 ; M7-22 2,5 → 1,5 | M0, M1, M4, M7 |
| C-19 | Conventions de chemins (contrats `src/`, routes `[locale]`) ; dépendances du tableau `01` §4 (M6 appelé par M5 et M7, barrière M7) | `01` |
| C-20 | Questions « `00_LISEZMOI.md` et `03_plan_agents.md` absents » closes (M0 Q-15, M5, M6 Q12, M7 Q10) ; `01` §5 corrigé (M0 Q-16) | M0, M5, M6, M7 |
| C-21 | 38 événements émis par des endpoints (§7) mais absents du §8 de leur module inscrits au registre §3 (le registre fait foi) | §3 |
| C-22 | M0 §8.2 : noms « à confirmer avec M6/M7 » alignés ; M0 ne marque plus les échéances d'un autre module | M0 |
| C-23 | `01_architecture.md` §2 et §8 : région principale Canada Est (Québec), EFVP et entente avant production pour tout traitement hors Québec, Rusan (Inde), passerelle de la FDA (États-Unis), Microsoft | `01`, `CLAUDE.md`, M0, M7 |

---

## 7. Activation de M8 — Statistiques (2026-11-29)

> Les ajouts proposés le 2026-11-28 pour M8 (`modules/M8_statistiques.md`, v0.1) sont **en vigueur** depuis le 2026-11-29 (spec M8 v0.2, construite sur la v0.1 proposée ; validation de Biomed attendue ; décisions DC-M8-01 et DC-M8-02 au §1.1). Ils ont été déplacés : préfixe `stats` au §3.1, règle `M8_EXEC_MONTHLY_REPORT` au §2 (ligne 168), 7 événements `stats.*` au §3.3 (traçabilité ; abonnement déclaré par M7), M8 ajouté à la colonne « Consommateurs déclarés » des 58 événements de M8 §8 ; REQ-M8-001 à 012 au §4. Matrice : `executive_reader` = L (tableaux M8, petits nombres masqués) ; détail au §4 de la spec M8.
