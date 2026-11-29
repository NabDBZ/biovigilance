# Journal des modifications — M5 (veille réglementaire et homologations)

Données de démonstration : **synthétiques seulement**. Les documents antérieurs de Biomed
(`timeline.json`, `revision.md`, `R1_exactitude.md`, `R2_finances_calendrier.md`, `model_d.py`,
`model_d.json`, trousse) **ne sont pas dans le dépôt** : les importateurs et les emplacements sont
prévus, les données réelles sont absentes.

## Non publié — [M5-01] Schéma Prisma M5

- `packages/db/schema/m5.prisma` : transcription du §5.1 (36 tables `m5_*`, 20 énumérations `M5*`).
- Migration `20261129200000_m5_01_init` : partie générée (instructions M5 seulement) + SQL brut :
  clés étrangères `_xfk` vers le socle, contrôles (double vérification REQ-M5-028, autorité,
  scores, motifs d'abandon et de suppression logique), une seule référence `frozen` par scénario
  (index partiel), PII des contacts chiffrées (`pii:` exigé), aucune suppression physique
  (déclencheurs), registres en ajout seulement (horloge, instantanés, VAN, recherches).
- Écarts à la spec : relations inverses explicites ; `deletedAt`/`deletedReason` et horodatages sur
  `M5Milestone`, `M5LicensorDeal`, `M5RegulatoryItem`, `M5ReferenceFact` ; `M5Baseline.supersededAt`,
  `changeReason` ; `M5MonthlyReport.documentVersionId` ; unicité (`dealId`, `itemCode`).
- Test : `packages/db/test/m5/m5-01-init.test.ts` (base jetable).

## Non publié — Lots du jalon D6 et veille (branche `feat/m5-homologations`)

- [M5-03] Référentiel versionné des frais et des normes (`reference/`), double vérification
  bloquante (REQ-M5-028), calcul du frais attendu (PME, crédit de 25 %, date d'effet ;
  393,38 $), graine du §5.6 (montants publics). Migration `m5_03_reference_status`.
- [M5-04] Échéances : `M5_RSD_RENEWAL_PREP`, `M5_MARKET_NOTIFICATION_30D` (1re vente),
  `M5_LABEL_SYNC_LICENSOR_30D`, `M5_REGCHANGE_COMMENT`, `M5_MONTHLY_REPORT` ; horloges de norme
  (famille B) : `standard_exceeded`, crédit appliqué. Horloges du travailleur non livrées.
- [M5-05] Autorisations : machine à états du §3.2, contrôles bloquants (LoA, statut PME, substances
  RSD contournables), gabarits du §5.3 (QO-43 : modification de LEPP par produit).
- [M5-28] Jalons : conversion des mois, passe avant, écart, états, chemin critique, gel signé,
  nouvelle version, instantanés. Migration `m5_28_milestone_forecast_input`.
- [M5-29a] Import des plans : lecteur de `timeline.json` (forme supposée, testée sur fichier
  synthétique), plan D du §5.5 (`packages/db/seed/m5/baselines/scenario_d_baseline.json`).
- [M5-30] Moteur de VAN derrière `NpvEngine` (description du §3.6), variante R2 derrière flag,
  configuration synthétique de démonstration ; **valeurs de contrôle de Biomed à importer**.
- [M5-31] Indicateurs et tableau de bord ; [M5-32] rapport mensuel au PDG (document M0,
  signatures `authored`/`reviewed`/`approved`, contenu WORM haché, mention LGO, PDF).
  Migration `m5_32_monthly_report_content`.
- [M5-07/10/16/19] Cadre `SourceConnector` (travailleur), connecteurs S01, S09, S11 désactivés par
  défaut (QO-57) ; [M5-26/27] application des exécutions côté API, correspondance, alertes,
  triage, score réglementaire du §3.5.
- [M5-33/34/39] Écrans E1, E3, E4 (Gantt accessible), E14 ; Playwright et axe-core en FR et en EN.
- [M5-40] Tests d'acceptation `apps/api/tests/acceptance/m5/*.feature`.

## Non publié — Suite de M5 (branche `feat/m5-suite`)

- [M5-04/07] Travailleur branché (`apps/worker/src/modules/m5.ts`, une ligne dans
  `WORKER_MODULES`) : file `m5-ingestion` (une exécution à la fois, tâche répétée par source
  **active** seulement ; aucune par défaut, QO-57 ; aucun appel réseau par défaut), passe
  quotidienne des horloges de norme (`m5-clocks`, 03 h 15 HE), commandes vers l'API par la file
  `m5-api` (`apply_run`, `evaluate_clocks`). État des observations conservé comme curseur de
  l'exécution (`M5IngestionRun.cursor`) ; disparitions détectées pour les listes complètes
  (`snapshot`). Côté API : consommateur de `m5-api` et répartiteur vers `m5-ingestion` sur un
  pilote injecté (demande `2026-11-29-m5-files-api.md`), service des sources (exécution manuelle,
  téléversement en mode dégradé, configuration auditée), observations GSUR, AC, pénuries,
  brevets, protection des données, extrait Canada Vigilance, réconciliation, propositions de
  référentiel détectées (S14). Module désactivé sous `NODE_ENV=test` (sauf `M5_WORKER=on`).
- [M5-06] Pipeline des concédants (`licensors/`) : fiches, étapes (P3 ; entente signée et LoA
  exigent le document, abandon motivé, aucun retour en arrière), liste de diligence (10 éléments),
  contacts **chiffrés** (`pii:`) et **masqués**, conditions financières filtrées par
  `m5.deal.financials` et lecture auditée (`view_pii` + `sensitive: financials` : l'action
  `view_sensitive` du §12 n'existe pas au catalogue de M0), comparaison des offres (coût effectif,
  seuils 45 % et 10 ans). Routes `/licensor-deals` et `/sources` montées dans les contrôleurs.
- Montage réel de M5 (`apps/api/src/modules/m5.ts`, après fusion de `main` : `PlatformTokensModule`,
  décision 2026-11-29b) : plateforme construite sur les jetons globaux du socle (dont
  `searchRecords`), dépôt PostgreSQL, contrôleurs `/api/v1/m5` et `M5_ROUTES` ; règles de
  signature des instantanés de M5 (`baseline`/`approved`, `regulatory_item`/`reviewed`) déclarées
  à `@biovigil/esign` ; `conditionalRoles` rétabli au manifeste. Services facultatifs absents
  (signatures, tâches, documents, référentiels) : appel refusé (`INVALID_STATE`), jamais ignoré.
- [M5-08] Registre des recherches (`searches/`) : `GET/POST /searches`, `GET /searches/:id`,
  `POST /searches/:id/link` ; preuves déposées dans le stockage WORM de M0, SHA-256 consigné et
  **revérifié à chaque lecture** (`HASH_MISMATCH`), filtres par source, période et texte ; un lien
  vers un fait de référence ouvre `M5_FACT_REVALIDATION_90D`.
- [M5-26/27] Routes REST de la veille : `GET /watch/products`, `GET/POST/PATCH /watchlist`,
  `GET /alerts` (avec `triageDueAt`), `POST /alerts/:id/triage`, `GET /regulatory-items`,
  `POST /regulatory-items/:id/{screen|assess|plan|close}` (service `RegchangeService` : score
  corrigé avec motif, tâche et échéance `M5_REGCHANGE_ASSESS`, évaluation `critical` signée
  `reviewed` par QA, plan d'action, clôture ou `not_applicable`), `GET/POST/PATCH
  /authority-questions` (`QuestionService`). Chaque alerte ouvre `M5_ALERT_TRIAGE`, marquée `met`
  au triage. Route provisoire `POST /regulatory-items/:id/review/challenge` (demande
  `2026-11-29-m5-routes-veille.md`).
- [M5-11 à 15, 17, 18, 20 à 25] Connecteurs `dpd_extract` (S02, réconciliation S01/S02 ≥ 99 %),
  `noc` (S03 + S04), `gsur` (S05, liste complète : ajouts et disparitions), `patent` (S06,
  3 tables), `rdi` (S07, extracteur PDF derrière une interface ; sans extracteur, mode manuel par
  CSV ; contrôles du nombre de lignes et de la date « Updated »), `shortages` (S10, jeton renouvelé
  sur 401, 429 repris par le moteur, débit borné, URL de base configurable, compte de service par
  secret), `cv_extract` (S08, aucune donnée en tables M5, événement pour M2), `hc_announcements`
  (S12, dédoublonnage par URL), `justice_xml` (S13, diff par article), `html_watch` générique et
  configurations `s14.json` à `s18.json` (propositions de frais et de normes, analyseurs RAMQ et
  INESSS, mode manuel par défaut pour S15). Lecteurs ZIP, CSV, XLSX, RSS/Atom sans dépendance.
  Tous **désactivés par défaut**, testés sur jeux figés synthétiques, sans appel réseau. Colonnes et
  motifs des sources non confirmées : configurables et marqués « à confirmer ».
- [M5-29b/c/d] Import de la documentation antérieure (`POST /imports/legacy`, essai à blanc par
  défaut) : emplacements prévus (`packages/db/seed/m5/legacy/…`, variable `M5_LEGACY_DIR`) ;
  **aucun fichier de Biomed dans le dépôt** : `file_missing`, aucune donnée inventée. Lecteurs
  (forme supposée, testée sur fichiers synthétiques) : `revision.md` (A, E-1, annexe),
  `R1_exactitude.md` (B, C, D ; verdicts mappés ; questions R1-D-n liées aux jalons D05, D08, D10),
  `README.md` et `NOTES-logique.md` de la trousse (liste de veille, fiches concédants des produits
  déjà au référentiel de M0, benchmarks ; DIN « 00000000 » refusé), pièces de la trousse et
  `agent2_etapes.md` déposées comme documents hérités. Idempotence par (fichier, SHA-256, mappage).
  Lecteurs de `R2_finances_calendrier.md` et `model_d.json` : `reader_pending` (forme inconnue).
- [M5-40] Acceptation : scénarios « Disparition d'une entrée de la GSUR », « Changement de frais
  détecté » et « Reproduction des valeurs de contrôle du modèle » (paramètres et revenus publiés au
  §3.6 : VAN de base 22,9, creux −7,25, récupération 2030, BAIIA 2033 6,89, prudent −1,2, trousse
  30,8, favorable 55,7, lancements + 6 mois 19,4 ; oxycodone, sémaglutide et leviers restent à
  contrôler avec `model_d.json`). Tests des valeurs du référentiel et des règles (REQ-M5-006, -010,
  -011, -012, -014, -016, -017, -019, -021) ; plus aucune dérogation de traçabilité pour M5.
- [M5-35/36/37/38, E2] Écrans : pipeline des concédants (E5, kanban par étape) et fiche
  concédant (E6 : diligence, contacts masqués, conditions financières masquées sans permission,
  avancement et abandon motivé) ; veille par molécule (E7) et boîte d'alertes (E8, triage de bout
  en bout) ; veille réglementaire (E9, présélection et clôture motivée) et questions aux autorités
  (E13) ; registre des recherches (E10, recherche manuelle), sources (E11, exécution et
  téléversement de bout en bout par `POST /api/v1/m0/files` puis `/sources/:code/upload`),
  référentiel (E12), import initial (E15, essai à blanc) ; fiche produit (E2, route
  `GET /products/:id/registration` livrée côté API). Navigation interne de M5 (`M5Nav`) ;
  libellés FR/EN ; Playwright et axe-core sans violation en FR et en EN.
