# Journal des modifications — @biovigil/db

## Non publié — [IA] QO-IA-07 : raison de signature réservée à l'enregistrement (2026-12-04)

- Migration `20261204150000_ia_l7_qo07_signature_reason_record_only` : `signatures.reason_record_only`
  (booléen non nul, `false` par défaut) et contrainte `signatures_reason_record_only_chk` (marque
  seulement avec une raison). Colonne figée par le déclencheur d'ajout seulement existant. Demande
  `docs/contract-requests/2026-12-04-ia-qo07.md`.

## Non publié — [IA] Intégration des demandes IA L5 et L6 (2026-12-04)

- Migration `20261204140000_m3_17_article_bibliographic` : `m3_article.journal_abbrev`, `volume`,
  `issue`, `pages` (nulles).
- Migration `20261204140100_ia_09_source_metadata` : `ai_source_document.revised_on`,
  `published_on` (CHECK de format), `bib_journal`, `bib_volume`, `bib_issue`, `bib_pages`,
  `file_id` (→ `file_objects`) et `m3_copy_id` (→ `m3_article_copy`) ; la table reste en ajout
  seulement. Aucune colonne d'auteur : les tables IA ne contiennent aucun nom de personne (les
  auteurs restent dans `m3_article`).

## Non publié — [IA] IA-01 L7 relecture et QA

- `schema/ai.prisma` et migration `20261204130000_ia_l7_ai_review` : `ai_review_event` (statut
  d'une section par génération, empreinte, liste de contrôle confirmée) et `ai_citation_open`
  (ouverture d'une citation), en ajout seulement (déclencheurs), contraintes CHECK ; aucune PII.

## Non publié — [IA] IA-01 L4 pipeline de génération

- `schema/ai.prisma` et migration `20261204120000_ia_l4_ai_drafts` : `ai_draft_run` (progression
  d'état contrôlée par déclencheur, colonnes figées, une exécution active par rapport) et
  `ai_draft_section` (ajout seulement) ; identifiants et empreintes seulement, aucune PII ni texte
  envoyé au modèle.

## Non publié — [IA] IA-01 L3 sources et passages

- `schema/ai.prisma` et migration `20261204110000_ia_03_ai_sources` : `ai_source_document`,
  `ai_source_page` (écart : texte des pages pour la visionneuse), `ai_source_passage` ; liste
  blanche des types et référence d'origine (CHECK), idempotence (`type`, `sha256`), ajout seulement
  (déclencheurs), aucune PII.
- `test/schema.test.ts` : admet le fichier `ai.prisma` et les migrations `<horodatage>_ia_<lot>_…`.

## Non publié — INT-FINAL

- `seed/synthetic-cross` : nœuds de classement des documents générés par M2 (`PV-M2-*`), M3
  (`PV-M3-LITERATURE`) et M5 (`RA-M5-LEGACY`, `M5-REPORT-MONTHLY`), conservation 25 ans (valeur
  prudente) ; sans eux, la création du document d'un RSA échoue (`classificationUnknown`).
- `seed/synthetic-cross` : compte de service `svc_m6_submissions` (travailleur de M6,
  `m6.transmission.read` seulement).
- `seed/synthetic-cross` appelle `seedM8` ; `seedM8` réutilise l'utilisateur système existant
  (clé unique émetteur et sujet) au lieu d'en créer un second (échec d'unicité).

## Non publié — Montage de M8

- `seed/m8/index.ts` : amorçage idempotent du compte de service `svc_m8_stats` (permissions
  techniques de lecture des agrégats et commande du travailleur, aucune écriture hors M8) et du
  nœud de classement `M8-STATS`. À appeler depuis `seed/synthetic-cross` (fichier INT).

## Non publié — [M8-03] Jeu fixe des indicateurs

- `seed/m8/fixture-kpi.ts` et `fixture-kpi.json` (généré par `seed/m8/generate.ts`) : jeu fixe
  synthétique `fixture-kpi@1` (période 2027-01-01 → 2027-02-28) qui donne les valeurs attendues des
  32 indicateurs du catalogue (REQ-M8-004). Aucune PII.

## Non publié — [M8-02] Schéma des statistiques

- `schema/m8_stats.prisma` et migration `20261201010000_m8_02_stats` : `m8_metric_definition`,
  `m8_fact_daily`, `m8_entity_state`, `m8_aggregate_pull`, `m8_snapshot`, `m8_exec_report`,
  `m8_export` (aucune PII). Une seule définition `approved` par code, définition approuvée et
  instantané gelé immuables, exports et lectures en ajout seulement, un rapport actif par mois,
  idempotence des faits par événement (écarts à la spec §5 : voir §17 de M8).
- Test `test/m8/m8-02-stats.test.ts` (REQ-M8-001, 003, 005, 009, 010).

## Non publié — [M6-27] Versions REP

- Migration `20261201010000_m6_27_rep_versions` : table `m6_rep_version_observation` (ajout
  seulement, sans suppression ni troncature) et colonne `m6_reconciliation.review_signature_id`
  (lien de la revue signée, complément du lot M6-21).

## Non publié — [M4-25] Jeu commun pour D3 et D4

- `seed/synthetic-cross` : licence de distributeur autorisé RSD fictive de Biomed
  (`M4_FACILITY_LICENCE_ID`, `SYNTH-RSD-0001`), nœud de classement `QA-M4-SUPPLY` et classe de
  conservation `M4_SUPPLY_RETENTION_NO_PURGE` ; `m4.job.run` pour `svc_m4_supply`.

## Non publié — [INT-APP] Jeu commun de l'application complète

- `seed/synthetic-cross` : comptes de service `svc_m2_safety`, `svc_m3_literature`,
  `svc_m7_quality` (permissions techniques seulement, jamais de signature) ; permissions de
  `svc_m1_icsr` alignées sur son contexte de service ; licence RSD d'installation synthétique
  (`regulatory_authorizations`, `SYNTH-RSD-0001`) ; catalogue des sources de M5 (désactivées) ;
  appel des amorçages de M2 (autorités étrangères) et de M3 (sources bibliographiques).

## Non publié — [M4-23] Compte de service de M4 dans le jeu commun

- `seed/synthetic-cross` : compte de service `svc_m4_supply` (`M4_SERVICE_ACCOUNT_ID`) avec
  `m6.submission.request`, `m6.submission.read` et `core.deadline.read` (décision
  `2026-11-29-m4-routes-ajoutees` §5) ; boucle commune avec `svc_m1_icsr`.

## Non publié — [M4-10] Retours et commandes écrites de M4

- `schema/m4_returns.prisma` : `M4WrittenOrder`, `M4Return`, `M4ReturnLine`. Ajouts : `signature_id`,
  `lines` (commande écrite), `incident_id`, `created_at` ; `document_version_id` de la commande
  facultatif (rendu PDF/A par M0). Migration `20261130010000_m4_10_returns` : commande écrite exigée
  pour une substance désignée hors de l'état `requested`, RQ/RQS présent à la réception,
  conservation ≥ 2 ans, `m4_destruction_line.return_id` → retour, aucune suppression.

## Non publié — M0-29 Destruction contrôlée (2026-11-29)

- Migration `20261130010000_m0_29_disposal_purge` : la garde `biovigil_document_version_guard`
  admet l'effacement du seul contenu d'une version (`content_ref`, `frozen_content`,
  `merge_snapshot`, `yjs_state` → NULL) pendant l'exécution d'une demande de destruction
  **approuvée** qui vise le document (`biovigil.disposal_request_id`) ; tout le reste demeure
  immuable.

## Non publié — [M7-03] Schéma de la Loi 25 (M7)

- `schema/m7_privacy.prisma` (M7 §5.3) : EFVP, communications hors Québec, registre des incidents de confidentialité (8 éléments du règlement, art. 7), avis.
- Migration `20261129220000_m7_03_privacy` : textes libres d'un incident en `bytea` (PII chiffrées par l'application) ; conservation du registre ≥ 5 ans depuis `aware_at` (QO-75, contrôle SQL) ; EFVP approuvée = signée, responsable consulté, conclusion adéquate et régime juridique évalué hors Québec ; flux hors Québec actif seulement avec une EFVP approuvée (déclencheur `M7_ART17_EFVP_REQUIRED`) et une entente écrite (clé obligatoire) ; avis en ajout seulement ; aucune suppression physique.
- Écarts : `approvedAt`, `approvedSignatureId`, `systemId` (barrière `M7_EFVP_BEFORE_GO_LIVE`) ; `M7CrossBorderTransfer.status` ; `M7PrivacyIncident.reportedById`.

## Non publié — [M7-02] Schéma de la qualité (M7)

- `schema/m7_quality.prisma` (M7 §5.2) : 17 tables (déviations, CAPA, PNF, matrice et attributions de formation, qualifications, fournisseurs, audits et constats, inspections, observations, demandes et sessions d'inspecteur, activations et tests de continuité, saisies rétrospectives).
- Migration `20261129210000_m7_02_quality` : clés `_xfk` (dont `m7_test_execution.deviation_id` et `m7_audit_trail_review.deviation_id` vers `m7_deviation`), contrôles (déviation planifiée appliquée seulement après approbation, CAPA close seulement après une vérification d'efficacité concluante, attestation de formation signée, demande d'inspecteur ≤ 72 h, saisie rétrospective vérifiée par une autre personne), aucune suppression physique (sauf la matrice de formation, paramétrage audité).
- Écarts : `inspectors` en Bytes chiffrés (PII professionnelles) ; `M7RetroEntry` ajoutée (§3.6) ; `M7Deviation.appliedAt`, `M7TrainingAssignment.waiverReason`, `M7InspectorSession.m0SessionId`, `M7ContinuityActivation.reconciliationSignedAt` ; `M7Sop.documentId`/`ownerId` facultatifs (les 49 PNF sont chargées avant la rédaction du document par Biomed).

## Non publié — [M4-15] Rapport mensuel RSD de M4

- `schema/m4_rsd.prisma` (ajouté après M4-16) : `M4RsdMonthlyReport`, `M4RsdMonthlyReportLine`.
  Ajouts : `revision_reason`, `authored_signature_id`, `created_at`. Migration
  `20261129201700_m4_15_rsd_monthly` : période, unité (`units`/`mg`), égalité du rapprochement
  (théorique = ouverture + mouvements ; écart = physique − théorique), **aucun passage à la
  signature avec un écart non rattaché** (`M4_MONTHLY_UNRECONCILED_VARIANCE`), aucune suppression.
- Correctif des migrations M4-05, M4-07, M4-13, M4-14 (non fusionnées) : les contrôles « motif
  non vide » utilisent `coalesce` (un motif NULL passait le CHECK). Test `test/m4/m4-verrous`.

## Non publié — [M4-16] Destructions RSD de M4

- `schema/m4_rsd.prisma` (ajouté après M4-14) : `M4Destruction`, `M4DestructionLine`. Ajouts :
  `request_signature_id`, `performer_person_id`, `wet_ink_attachment_id` (QO-33), `created_at`.
  Migration `20261129201600_m4_16_rsd_destruction` : témoins distincts entre eux et de l'exécutant,
  exécution impossible sans autorisation, quantités positives, aucune suppression.

## Non publié — [M4-13] Pénuries et cessations de M4

- `schema/m4_shortages.prisma` : signaux, pénuries, mises à jour, cessations, surveillance de
  l'absence de vente, demandes des autorités (M4 §5). Ajouts : `day0_at` (jour 0 retenu, QO-45),
  `dismiss_signature_id`, `decision_signature_id`, `alert_at` (dernière vente + 10 mois),
  `created_at`. Migration `20261129201450_m4_13_shortages` : clés étrangères `*_xfk` (dont
  `m4_recall.shortage_id`), rejet signé, affichage HPS prouvé, échéance postérieure à la
  réception, aucune suppression.

## Non publié — [M4-14] Incidents RSD de M4

- `schema/m4_rsd.prisma` (premier lot du fichier partagé) : `M4RsdIncident`, `M4RsdIncidentLine`,
  `M4ExplainedLossThreshold`. Ajouts au §5 : `day0_at` (jour 0 effectif, QO-34), `m1_case_id`,
  `m1_intake_id` (unique : idempotence INT-05), `not_applicable_reason`, `decision_signature_id`,
  `backdated_reason`, `hc_document_version_id`, `created_at` ; seuils : signatures `authored` et
  `approved`, auteur. Migration `20261129201400_m4_14_rsd_incidents` : `knowledge_at <= created_at`,
  `day0_at <= knowledge_at`, rapport de police complet, `not_applicable` justifié et signé,
  quantités positives, aucune suppression ; `m4_complaint.rsd_incident_id` → incident.

## Non publié — [M4-07] Rappels de M4

- `schema/m4_recalls.prisma` : rappels, lots visés, rapports à Santé Canada, destinataires,
  communications, vérifications d'efficacité, rappels simulés (M4 §5). Ajouts : `consignees_frozen_at`,
  `consignees_signature_id` (gel signé de la liste), `cancel_reason`, `ack_token` (accusé par lien
  unique sans PII), `created_at`. Migration `20261129200700_m4_07_recalls` : clés étrangères
  `*_xfk` ; contrôles (justification si le niveau détaillant est exclu, rappel ordonné daté,
  lancement après la décision avec liste gelée, annulation motivée, langue FR/EN) ; **verrou du
  lancement en base** sans rapport `comms_prelaunch` envoyé (REQ-M4-002) ; aucune suppression.

## Non publié — [M4-06] ERS de M4

- `schema/m4_complaints.prisma` (ajouté après M4-05) : `M4HealthHazardAssessment`, énumérations
  `M4HhaDecision`, `M4RecallClass` ; ajout `decision_signature_id`, `created_at`. Migration
  `20261129200600_m4_06_hha` : décision datée et signée, classe exigée pour un rappel, ERS décidée
  immuable, aucune suppression ; `m4_complaint.hha_id` → ERS.

## Non publié — [M4-05] Plaintes qualité de M4

- `schema/m4_complaints.prisma` : modèle `M4Complaint` (M4 §5) ; ajout `ae_handoff_at`
  (transfert à M1 publié, REQ-M4-019) et `created_at`. Migration `20261129200500_m4_05_complaints` :
  clés étrangères `*_xfk`, contrôles (numéro `BIO-PQ-AAAA-NNNNNN`, clôture datée, motif de
  suppression logique), aucune suppression physique (`m4_refuse_delete`).

## Non publié — [M4-01] Schéma des imports de M4

- `schema/m4_imports.prisma` (M4 §5, §11.3) : lots d'import et erreurs, clients, lots de fabrication,
  mouvements de stock, inventaires et lignes, prévisions d'approvisionnement et de demande, commandes
  en souffrance (`M4Backorder`, ajouté : le fichier `backorders` du §11.3 n'avait pas de modèle).
  Ajouts au §5 : `m4_stock_movement.location` (emplacement, rapprochement par lot et emplacement) et
  `is_sample` (échantillons, REQ-M4-014).
- Fichiers à plat `schema/m4_*.prisma` (et non `schema/m4/`) : le test 03 §8.1 de M0 n'admet que des
  fichiers `m<n>*.prisma` à la racine du dossier.
- Migration `20261129200100_m4_01_imports` : clés étrangères SQL `*_xfk` vers le socle et entre tables
  M4 ; contrôles (quantité non nulle, période, hachage) ; mouvements et erreurs immuables ; lot
  d'import : seuls le statut, l'acceptation et les compteurs changent, aucune suppression.

## Non publié — [M2-01] Schéma de M2 (rapports périodiques et signaux)

- `schema/m2.prisma` : transcription de M2 §5 (19 modèles, 37 énumérations), sans relation Prisma vers `core.prisma` ; suppression logique sur tous les modèles.
- Migration `20261129200000_m2_01_init` : DDL généré, 72 clés étrangères `_xfk` (substances, users, partners, documents, document_versions, deadlines, submissions, signatures, search_records, file_objects) et entre tables M2 ; contrôles (périodes ordonnées, méthode d'exposition obligatoire, hors portée motivé, rapport final signé et conclu, cycle de veille ≤ 72 h, formats des numéros) ; déclencheur anti-chevauchement des périodes d'un calendrier ; instantanés de compilation et exécutions de veille en ajout seulement ; DELETE et TRUNCATE refusés sur les 19 tables.
- Écarts : les « → Attachment » de la spec référencent `file_objects` (aucune API d'Attachment publiée) ; l'exclusion des chevauchements est un déclencheur au lieu de `EXCLUDE USING gist` (btree_gist non déclarée par `core.prisma`).
- `seed/m2/` : 13 autorités étrangères nommées par la spec M2 (§11), idempotent. **La liste officielle S14 (22 autorités) n'a pas pu être consultée** : les 9 autres restent à saisir par le paramétrage (M2-15). Aucun script `package.json` ajouté (fichier de M0) : `tsx seed/m2/index.ts`.

## Non publié — [M3-01] Schéma Prisma de M3 (veille bibliographique)

- `schema/m3.prisma` : 12 tables `m3_*` (sources, stratégies versionnées, termes, requêtes, exécutions, articles, notices par exécution, tris, issues, copies, licences, revues de sources locales), 15 énumérations.
- Migration `20261129200100_m3_01_init` : clés étrangères SQL vers le socle (`_xfk`) ; contrôles (fenêtre, fréquence ≤ 14 j sans justification, exécution terminée ⇒ `SearchRecord`, critère manquant, critère d'exclusion, jour 0 d'un cas valide, voie d'obtention d'un texte intégral, séparation des tâches du contrôle qualité) ; index unique partiel (une stratégie active par substance) ; index `pg_trgm` du titre ; suppression physique interdite, notices et revues locales en ajout seulement.
- `seed/m3` : sources PubMed, Embase (import manuel) et liste provisoire de revues locales et de congrès (à confirmer par Biomed).
- Écart à la spec §5 : les pièces désignent un `FileObject` (`POST /api/v1/m0/files`).

## Non publié — [M7-01] Schéma de la validation (M7)

- `schema/m7_validation.prisma` (M7 §5.1) : 14 tables `m7_*` (inventaire, évaluations des risques, registre des REQ, URS, cas et exécutions de tests, versions, instantanés de matrice, qualification des connecteurs M6, changements, revues périodiques, revues de piste d'audit et d'accès, tests de restauration) et 5 énumérations.
- Migration `20261129200000_m7_01_validation` : clés `_xfk` vers le socle, contrôles (format des REQ, VSR obligatoire pour `validated`/`released`, exécutant ≠ réviseur), exécutions en ajout seulement (seules la revue et la déviation sont consignées), instantanés, qualifications et revues techniques immuables, aucune suppression physique.
- Écarts à la spec : `createdAt`/`updatedAt` ajoutés ; `M7Release.vsrSignatureId`/`vsrApprovedAt` (preuve de la barrière) ; table `m7_connector_qualification` (qualification d'un canal M6 par l'AQ, jamais automatique).

## Non publié — [M0-59c] Corrections de contrat pour la démo D2

- Migration `20261129030000_m0_59c_contrats_d2` : `audit_events.metadata` (objet, seulement en `schema_version >= 2`), `audit_anchors.file_id` (FK `file_objects`, `RESTRICT`), `event_outbox.actor_kind` (`ActorType`), `document_links.deleted_at`/`deleted_by`/`delete_reason` (renseignés ensemble, motif non vide). Aucune dérive du schéma.

## Non publié — [M0-24] Immuabilité des versions signées

- Migration `20261129020000_m0_24_signed_version_immutable` (SQL brut, aucune dérive du schéma) :
  - `document_versions` : aucune suppression ni troncature ; identité figée ; une version
    `in_review`/`approved` garde son contenu figé, son instantané et son hachage (seul le retour à
    `draft` les efface) ; une version `signed`/`submitted`/`superseded`/`obsolete` est immuable hormis
    les transitions permises (§3.2) et `superseded_by_id` ; `signed` exige `locked_at` et
    `hash_sha256` ;
  - `signature_steps` : aucune suppression ; aucune modification après la signature de la version ;
  - `document_renditions` : ajout seulement ;
  - `REVOKE` correspondants pour `biovigil_app`.
- Test de schéma : les migrations suivant `0001_core` suivent `<horodatage>_m<n>_<lot>_<slug>`.

## 0.1.0 — 2026-11-28 — [M0-04] Schéma core.prisma v0 (jalon C0)

### Ajouté

- `schema/core.prisma` : transcription de M0 §5.2 (fait foi), décisions de `04_registres_transverses.md` §1
  incluses (A1 à A19) : **54 modèles** (53 de M0 §5.2 + `NumberSequence`) et **42 énumérations**.
- Prisma **6.19.3** épinglé (`prisma`, `@prisma/client`), schéma multifichier par `prisma.config.ts`
  (`schema: 'schema'`, `migrations.path: 'migrations'`) ; le dossier `schema/` accueillera les fichiers
  `m<n>*.prisma` des modules, sans relation Prisma vers `core.prisma` (décision M4-00).
- Migration `migrations/0001_core/migration.sql` : partie générée par `prisma migrate dev --create-only`,
  puis SQL brut :
  - extensions `pgcrypto`, `pg_trgm`, `unaccent`, `citext` ;
  - configurations plein texte `biovigil_fr` (`french` + `unaccent`) et `biovigil_en` ; colonnes
    `search_entries.tsv_fr`/`tsv_en` `GENERATED ALWAYS … STORED` (titre poids A, corps poids B) + index GIN ;
    index trigrammes sur `search_entries.title`, index GIN sur `search_entries.dins` ;
  - **ajout seulement** : déclencheurs `BEFORE UPDATE OR DELETE` et `BEFORE TRUNCATE` sur `audit_events`,
    `auth_events`, `deadline_reminders`, `signatures`, `event_outbox` (tous les rôles, propriétaire compris) ;
    `signatures` : seule l'invalidation unique (`invalidated_at` + `invalidation_reason`) d'une signature dont
    la version est `draft`/`in_review`/`approved` est permise ; `event_outbox` : seuls `published_at` et
    `attempts` évoluent avant publication, puis la ligne est figée ; aucune suppression ;
  - rôle `biovigil_app` (NOLOGIN, distinct du propriétaire) : droits CRUD sur les tables du schéma (et par
    défaut sur les tables futures), `REVOKE UPDATE, DELETE, TRUNCATE` sur les tables en ajout seulement,
    `GRANT UPDATE (invalidated_at, invalidation_reason)` sur `signatures`, `REVOKE DELETE` sur `event_outbox`,
    aucun droit sur `_prisma_migrations` ;
  - `CHECK (din ~ '^[0-9]{8}$')`, calendriers `CA_FED`/`QC`/`ON`, format des hachages d'audit et de
    signature, cohérence de la cible d'une signature, `auth_method = 'oidc_reauth_mfa'` (DC-M0-ESIGN) ;
  - garde de la chaîne d'audit (`BEFORE INSERT`) : `pg_advisory_xact_lock(2026112804)`, `seq` strictement
    croissant, `prev_hash` = hachage du dernier événement (64 zéros pour le premier). Le SHA-256 (JCS) reste
    calculé par `@biovigil/audit` (M0-17) sous le même verrou ;
  - numérotation lisible `biovigil_number(prefix, year DEFAULT année HE, width DEFAULT 6)` →
    `BIO-<PRÉFIXE>-AAAA-NNNNNN`, compteur transactionnel par (préfixe, année) dans `number_sequences`
    (un ROLLBACK rend le numéro), `SECURITY DEFINER`, exécutable par `biovigil_app` seulement.
- `src/index.ts` : constantes partagées (`AUDIT_CHAIN_LOCK_KEY`, `AUDIT_CHAIN_GENESIS_HASH`, `DIN_PATTERN`,
  `BUSINESS_NUMBER_PATTERN`, `APPEND_ONLY_TABLES`, `APP_DB_ROLE`, `isValidDin`).
- `seed/synthetic/**` : amorçage idempotent 100 % synthétique (5 organisations dont Biomed et Rusan Pharma
  avec adresses fictives, 5 partenaires, 11 substances classées RSD, les 10 produits de
  `CONTEXTE_BIOMED.md`, 11 présentations aux DIN **fictifs** `99xxxxxx`, 11 rôles RBAC, 10 utilisateurs
  fictifs `@example.test`, 20 attributions, 5 personnes et désignations réglementaires). Aucun jour férié
  (dates non fournies par la spec). Refusé si `NODE_ENV=production`.
- Tests Vitest (bases jetables `biovigil_m004_*` créées à partir de `TEST_DATABASE_URL`) : `prisma validate`,
  `migrate deploy` sur base vierge et rejeu, absence de dérive (`prisma migrate diff --exit-code`), plein texte,
  immuabilité (UPDATE/DELETE/TRUNCATE refusés, REVOKE pour `biovigil_app`), chaîne d'audit, CHECK du DIN,
  numérotation, amorçage exécuté deux fois.

### Écarts de transcription par rapport à M0 §5.2

- Énumérations écrites une valeur par ligne (la forme sur une ligne n'est pas une syntaxe Prisma valide) ;
  commentaires d'en-tête des modèles reportés au-dessus de `model` (`prisma format` les supprime sinon).
- `NumberSequence` ajouté (support de `biovigil_number`, sinon `migrate diff` proposerait de le supprimer).
- `SearchEntry` : index GIN déclarés dans le schéma et `@default(dbgenerated(…))` reprenant l'expression
  des colonnes générées, pour que `prisma migrate diff` ne détecte aucune dérive.
- `search_entries.dins` (tableau) : index GIN d'appartenance (`@>`) et non trigrammes (pg_trgm ne s'applique
  pas à un `text[]`).
- `@default(uuid(7))` conservé : Prisma 6.19 le génère **côté client** (QO-69 : génération applicative) ;
  aucune valeur par défaut d'`id` en base, un INSERT SQL brut fournit son UUID v7.

### Notes pour les lots suivants

- Une table de module en ajout seulement doit faire son propre `REVOKE` et poser le déclencheur
  `biovigil_forbid_modification()` dans sa migration.
- Le test de qualification « altération par le propriétaire du schéma » (M0 §13, REQ-M0-020) doit
  désactiver temporairement `audit_events_append_only` (`ALTER TABLE … DISABLE TRIGGER`).
- Les numéros à motif propre (ex. `BIO-SOP-PV-001`, `DocumentTypePolicy.numbering_pattern`) restent à la
  charge de M0-23.
