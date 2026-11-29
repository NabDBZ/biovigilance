# Journal des modifications — @biovigil/db

## Non publié — [M7-03] Schéma de la Loi 25 (M7)

- `schema/m7_privacy.prisma` (M7 §5.3) : EFVP, communications hors Québec, registre des incidents de confidentialité (8 éléments du règlement, art. 7), avis.
- Migration `20261129220000_m7_03_privacy` : textes libres d'un incident en `bytea` (PII chiffrées par l'application) ; conservation du registre ≥ 5 ans depuis `aware_at` (QO-75, contrôle SQL) ; EFVP approuvée = signée, responsable consulté, conclusion adéquate et régime juridique évalué hors Québec ; flux hors Québec actif seulement avec une EFVP approuvée (déclencheur `M7_ART17_EFVP_REQUIRED`) et une entente écrite (clé obligatoire) ; avis en ajout seulement ; aucune suppression physique.
- Écarts : `approvedAt`, `approvedSignatureId`, `systemId` (barrière `M7_EFVP_BEFORE_GO_LIVE`) ; `M7CrossBorderTransfer.status` ; `M7PrivacyIncident.reportedById`.

## Non publié — [M7-02] Schéma de la qualité (M7)

- `schema/m7_quality.prisma` (M7 §5.2) : 17 tables (déviations, CAPA, PNF, matrice et attributions de formation, qualifications, fournisseurs, audits et constats, inspections, observations, demandes et sessions d'inspecteur, activations et tests de continuité, saisies rétrospectives).
- Migration `20261129210000_m7_02_quality` : clés `_xfk` (dont `m7_test_execution.deviation_id` et `m7_audit_trail_review.deviation_id` vers `m7_deviation`), contrôles (déviation planifiée appliquée seulement après approbation, CAPA close seulement après une vérification d'efficacité concluante, attestation de formation signée, demande d'inspecteur ≤ 72 h, saisie rétrospective vérifiée par une autre personne), aucune suppression physique (sauf la matrice de formation, paramétrage audité).
- Écarts : `inspectors` en Bytes chiffrés (PII professionnelles) ; `M7RetroEntry` ajoutée (§3.6) ; `M7Deviation.appliedAt`, `M7TrainingAssignment.waiverReason`, `M7InspectorSession.m0SessionId`, `M7ContinuityActivation.reconciliationSignedAt` ; `M7Sop.documentId`/`ownerId` facultatifs (les 49 PNF sont chargées avant la rédaction du document par Biomed).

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
