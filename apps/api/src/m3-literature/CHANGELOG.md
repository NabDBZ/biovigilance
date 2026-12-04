# Journal des modifications — M3 (veille bibliographique, `apps/api/src/m3-literature`)

## [M3-17] Métadonnées bibliographiques PubMed — 2026-12-04

Demande `docs/contract-requests/2026-12-04-ia-l5-metadonnees-bibliographiques.md` (intégration M0).

### Ajouté

- Analyseur PubMed : `journalAbbrev` (`ISOAbbreviation`, sinon `MedlineTA`), `volume`, `issue`,
  `pages` (`MedlinePgn`, sinon `StartPage`-`EndPage`) ; doublure `toPubmedXml` et fichier fixe
  synthétique enrichis.
- `m3_article` : colonnes nulles `journal_abbrev`, `volume`, `issue`, `pages` (migration
  `20261204140000_m3_17_article_bibliographic`) ; renseignées à la création, complétées sans
  écrasement au dédoublonnage (avant/après audités).

## [M3-MOUNT] Montage réel dans l'API et le travailleur — 2026-11-29

Demande `docs/contract-requests/2026-11-29-m3-montage-api.md` (points 2 à 8 acceptés).

### Ajouté

- `apps/api/src/modules/m3.ts` (`M3MountModule`) : contrôleurs `/api/v1/m3` montés sur les
  jetons globaux du socle (horloge, audit, bus, autorisation, signatures, tâches, échéances,
  `SearchRecordService`, stockage, PII, paramètres), dépôt `PrismaM3Store`, transactions Prisma
  (transaction ouverte réutilisée), documents `TPL-M3-*` publiés dans le dépôt de M0 (contenu
  généré, classement `M3_DOCUMENT_CLASSIFICATION_CODE`, défaut `PV-M3-LITERATURE`), règles de
  signature des instantanés (`common/signing-rules.ts` : stratégie `approved`, issue `reviewed`),
  abonnements `M3_SUBSCRIPTIONS` sur le bus, compte de service `svc_m3_literature`
  (`M3_SERVICE_ACCOUNT_ID`) pour la passe quotidienne et les appels à M1, port M1 en processus
  (jeton `biovigil:m1:LiteraturePort`) ou HTTP (`M3_M1_BASE_URL` + `M3_M1_SERVICE_TOKEN`), sinon
  indisponible (file de réessai). Processeur de la passe quotidienne hébergé par l'API (file
  BullMQ `m3-literature`, `M3_DAILY_QUEUE_NAME`, `M3_DAILY_CONSUMER=off`).
- `apps/worker/src/modules/m3.ts` (une ligne dans `WORKER_MODULES`) : déclaration de la tâche
  répétée `m3-daily` (02 h HE).
- §2 : variante `days_<n>` de `M3_LIT_SEARCH_CYCLE` pour une fréquence de 1 à 14 j (le jour 0
  n'est plus décalé ; au-delà de 14 j avec justification signée, le décalage justifié reste).
- §5 : `PdfLibWatermarker` (`pdf-lib` 1.17.1 ajouté à `apps/api`) : diagonale et pied de page sur
  chaque page ; PDF illisible refusé.
- §6 : `attribution` facultatif dans chaque issue proposée (`attributeProduct` côté serveur).
- §7 : `brandUnidentified` transmis à M1 (la citation garde la mention, lecture humaine).
- §8 : `m3.qc.sample_rate` et `m3.search.default_frequency_days` lus par `SettingsService.value`
  (valeur approuvée bornée, sinon valeur prudente).
- `scheduleM3` fournit toujours une preuve du jour 0 (exigée par le moteur de M0).
- Acceptation sur la pile réelle : `tests/acceptance/m3/montage-pile-reelle.acceptance.test.ts`
  (signature réelle, document publié, routes, passe quotidienne consommée par l'API).

### Écarts

- Le compte de service de M3 n'est pas amorcé en base (acteur `service` sans ligne `users`) ;
  le nœud de classement `PV-M3-LITERATURE` est à créer dans le plan de classement de Biomed (le
  test le crée).

## Non publié — [M3-16] Acceptation et E2E

- Tests d'acceptation `apps/api/tests/acceptance/m3/` (`.feature` du §13 + `.acceptance.test.ts`, titres étiquetés `@REQ-M3-NNN`) : stratégies et exécutions (dont un parcours HTTP par le module Nest et la garde des permissions), dédoublonnage, jour 0 et validité, droits d'auteur, synthèse de période, paquet de preuves ; 25 scénarios, les 23 exigences REQ-M3-001 à 023 couvertes.
- Banc HTTP `test-support/http.ts` (module M3 monté, `PermissionGuard`, filtre d'erreurs).
- Playwright `apps/web/tests/e2e/m3/` : 8 écrans en FR et EN sans violation axe-core, tableau de bord (état, compte à rebours, responsable, prochaine action), tri L1 au clavier, tri L2 et cas ; API de M3 interceptée (données synthétiques).
- Matrice `docs/validation/m3-trace.csv` (REQ → test).
- Écart : la spec écrit « 422 VALIDATION » ; le socle renvoie HTTP 400 pour `VALIDATION` (`ERROR_HTTP_STATUS`).

## Non publié — [M3-15] Tableau de bord, indicateurs et preuves

- `DashboardService` : `GET /dashboard` (route locale : dossiers — stratégies, exécutions, notices L1/L2, issues et cas, synthèses, sources locales — avec état, échéance ouverte, rôle responsable, prochaine action ; calendrier de couverture par substance × source : exécutions réalisées, écarts échus, prochaine exécution attendue) ; `GET /kpis` (13 indicateurs du §9, vérifiés sur un jeu fixe).
- `EvidenceService` : `POST /evidence-packages` (index `TPL-M3-EVIDENCE-INDEX` et journal consolidé `TPL-M3-RUN-LOG` publiés dans le dépôt de M0 ; archive ZIP — index, journal, pièces — déposée WORM 25 ans ; audit `export`), `GET /evidence-packages/:id` ; écrivain ZIP minimal (`evidence/zip.ts`).
- Planificateur : l'exécution a lieu le jour de l'échéance du cycle (`windowTo + fréquence`, 02 h HE) — jamais en retard sur `M3_LIT_SEARCH_CYCLE`.
- Écrans `apps/web/app/[locale]/(literature)/m3/` : tableau de bord (calendrier de couverture, dossiers avec compte à rebours), stratégies par molécule et fiche (termes par catégorie, complétude, requêtes et empreintes), calendrier des exécutions (attendues, réalisées), tri L1 (surlignage des termes et de l'annexe REQ-M3-007, raccourcis `N`/`A`/`C`/`F`, motifs), tri L2 (grille des 4 critères, issues, jour 0 et base), cas créés (transmission à M1), synthèses de période ; mention du NCBI sur les écrans PubMed ; client typé par les contrats ; libellés `m3.*` FR/EN.

## Non publié — [M3-13] Contrôle qualité

- `QcService` : échantillon mensuel déterministe des décisions L1 `not_relevant` du mois précédent (10 %, valeur prudente du manifeste ; au moins 20 ; toutes s'il y en a moins), tiré par la passe quotidienne le 1er du mois, échéance `M3_LIT_QC_SAMPLE` ; `GET /qc/samples` (aveugle : identifiants seulement) ; `POST /qc/samples` (second réviseur ≠ auteur de la décision L1, bloquant ; audit `verify_second_person`) ; désaccord sur un cas potentiel → décision L1 remplacée et paire remise en file L1 ; taux de désaccord (`stats`) ; échéance satisfaite quand l'échantillon est revu.
- Écart : le taux est la valeur prudente du manifeste (aucun lecteur de paramètre non booléen au contrat `SettingsService` ; demande §8).

## Non publié — [M3-12] Sources locales

- `LocalSourceService` : `GET /sources`, `GET /sources/:id`, `PUT /sources/:id` (audit `config_change` ; API Embase refusée, QO-55), `GET /local-sources` (dernière revue, échéance), `POST /local-sources/:id/reviews` (« rien trouvé » ou articles saisis et dédoublonnés, nombre contrôlé, `SearchRecord` dans la transaction, preuve facultative), échéance `M3_LIT_LOCAL_SOURCE_REVIEW` satisfaite puis replanifiée (`reviewEveryDays`), planification initiale par la passe quotidienne.
- Écart : `literature.run.completed` (annoncé au §7 pour la revue locale) n'est pas émis — sa charge utile exige une exécution et une stratégie ; la revue est tracée par le `SearchRecord`.

## Non publié — [M3-06] Import manuel (Embase et autres)

- `ImportService` : étape 1 de l'assistant (`GET /runs/:id/import-instructions` : requête exacte, empreinte, fenêtre), `POST /runs/:id/import` — exécution `manual_pending` seulement, format admis par la source, fichier et **preuve** obligatoires (présents dans le stockage), date et heure d'exécution (ni future, ni antérieure à la fin de la fenêtre), nombre importé = nombre affiché sinon justification ; dédoublonnage, `SearchRecord`, `M3_LIT_MANUAL_IMPORT` satisfaite, cycle suivant planifié, audit `import` (empreinte du fichier).
- Analyseurs RIS, CSV (RFC 4180, `,` ou `;`) et XML Embase (structure **à confirmer**), XML PubMed (mode dégradé) ; exports synthétiques `tests/fixtures/m3/imports/`.
- Option API Embase désactivée (`M3_EMBASE_API_ENABLED = false`, QO-55). Écran de l'assistant : lot M3-15.

## Non publié — [M3-14] Synthèse de période (vers M2)

- `PeriodSummaryService` : `GET /period-summary?substanceId&from&to&asOf` (compte de service M2 ; aucune PII ; reproductible à `asOf`) — couverture sans écart par source, exécutions avec `SearchRecord`, cas (jour 0, lien M1), signaux, constats RSA, études sur données secondaires ; consommation de `safety.report.data_locked` : échéance `M3_LIT_PERIOD_SUMMARY` (10 j), document `TPL-M3-PERIOD-SUMMARY` en FR et EN, `literature.period_summary.ready` (`coverageOk`) ; échéance satisfaite si la couverture est complète, sinon ouverte jusqu'à la régénération (`POST /period-summaries/:id/regenerate`).
- Gabarit déclaratif `packages/documents/templates/m3/period-summary/template.json`.
- Migration `m3_14_period_summary` : table `m3_period_summary` (FK substances, documents, versions, échéances ; aucune suppression).

## Non publié — [M3-10] Transmission à M1 et M2

- `HandoffService` : `POST /api/v1/m1/cases/from-literature` (DC-M3-01, idempotent sur `m3OutcomeId`, seul chemin INT-06) après la confirmation du PSQ ; jour 0 et base (correspondance vers `LITERATURE_DAY0_BASES` de M1), mention « marque non identifiée » dans la citation (demande §7), auteur principal et contact déchiffré (PII, finalité `export`), copie et traduction jointes ; `handoffStatus` `sent`/`failed`/`linked_existing`, `m1IntakeId`, `m1CaseId`, `literature.case.handed_off`, `M3_LIT_CASE_HANDOFF` satisfaite ; file de réessai (passe quotidienne, `POST /outcomes/:id/handoff`) sans doublon ; `icsr.case.created` (`sourceRef`) lie le cas après une revue de doublon ; `icsr.case.nullified` annote l'issue (audit).
- Signal et constats vers M2 : événements émis à la confirmation (lot M3-09).
- Adaptateur HTTP `HttpM3M1Port` (contrats M1 validés, 5xx/429/réseau → M1 indisponible) ; abonnements `registerM3Subscriptions` (`icsr.case.created`, `icsr.case.nullified`, `safety.signal.validated`, `core.deadline.missed`).
- Migration `m3_10_handoff` : `m1_intake_id` (unique), `handoff_attempts`, `handoff_error`, `handed_off_at` ; contrôles (envoi ⇒ intake ; transmission ⇒ cas valide).

## Non publié — [M3-09] Tri de niveau 2 et issues

- Tri L2 (`POST /screening`, `level: L2`) : exige une décision L1 `potential_icsr` ou `needs_full_text` et la grille des 4 critères par patient.
- `OutcomeService` : issues multiples ; `valid_case` = un patient identifiable dont les 4 critères sont réunis (un seul cas par patient) ; jour 0 calculé par le serveur (`computeLiteratureDay0` : notice, texte intégral si L1 `needs_full_text`, tiers sous contrat, résumé de congrès) ; assistant d'attribution (`attributeProduct`) ; sans assistant, produit présumé Biomed (prudent) ; contrôle croisé M1 → `linked_existing` ; confirmation par le PSQ (e-sign `reviewed`, `TPL-M3-L2-FORM`), jour 0 modifié avec motif et `m3.day0.override` (audité) ; renvoi par le PSQ (suppression logique) ; événements `literature.case.identified` (+ `M3_LIT_CASE_HANDOFF`), `literature.signal_candidate.raised`, `literature.asr_finding.recorded` (citation sans PII) ; `M3_LIT_L2_REVIEW` satisfaite.
- Routes locales : `POST /outcomes/:id/sign-challenge`, `POST /articles/:id/attribution`, `GET /outcomes` (demande §3, §4). Écart : `presumedOwnProduct` et l'entrée de l'assistant absents de `m3OutcomeProposalSchema` (option de service ; demande §6).
- Copies : dates de demande et de réception futures refusées.

## Non publié — [M3-11] Textes intégraux et droits d'auteur

- `CopyService` : copie avec voie d'obtention obligatoire (licence notée pour l'accès libre, licence référencée vérifiée, devise du coût), demande et réception (`M3_LIT_FULLTEXT_REQUEST` satisfaite, `M3_LIT_L2_REVIEW` planifiée au jour de réception, base du jour 0 « texte intégral »), affichage et téléchargement filigranés sur chaque page (« Copie à usage interne de pharmacovigilance — Biomed — {utilisateur} — {date} »), audités (`export`, `kind: view|download`), réservés à `m3.copy.view` ; fourniture à Santé Canada journalisée (demande, licence, fondement) ; registre des licences avec conflit de conservation (< 25 ans) signalé.
- Interface `M3Watermarker` : `RefusingWatermarker` par défaut (refus d'afficher sans moteur PDF, demande §5), `FakeWatermarker` en test.

## Non publié — [M3-08] Tri de niveau 1

- `ArticleService` : `GET /articles` (recherche sur le titre et le résumé seulement, `m3.fulltext.indexing=false`), `GET /articles/:id` (tris, issues, copies ; contact de l'auteur **masqué**), `POST /articles/manual` (dédoublonnage, contact chiffré par `PiiCrypto`, réception par le tiers sous contrat = jour 0 de `M3_LIT_L1_SCREEN`) ; rattachement aux substances par les exécutions, sinon par les termes de la stratégie active.
- `ScreeningService` : file L1/L2 par paire article × substance triée par âge avec l'échéance ouverte, décision L1 (motif obligatoire pour `not_relevant`) unitaire ou par lot, décision remplacée (`supersededById`), `literature.article.screened`, `M3_LIT_L1_SCREEN` satisfaite, `M3_LIT_FULLTEXT_REQUEST` et `M3_LIT_L2_REVIEW` planifiées ; notice `duplicate_prior` hors file, `updated_prior` en file.
- Écrans (surlignage, raccourcis clavier, accessibilité) : lot M3-15.

## Non publié — [M3-07] Dédoublonnage

- `DedupeService` (ingestion des notices des exécutions et imports) : identité exacte PMID → DOI normalisé → PUI, empreinte SHA-256 (titre normalisé, premier auteur, année ; refusée si identifiants contradictoires), similarité de trigrammes (calcul `pg_trgm`) ≥ 0,92 avec le même premier auteur → fusion **proposée** (`mergeProposals`, `decideMerge` audité), `duplicate_in_run`, `duplicate_prior`, `updated_prior` (résumé ajouté, rétractation, erratum ; version des métadonnées incrémentée), contrôle croisé M1 (DC-M3-02).
- Nouvel article : audit `create`, échéance `M3_LIT_L1_SCREEN` (jour 0 = première récupération, ou réception par le tiers sous contrat).

## Non publié — [M3-05] Planificateur et couverture

- `RunService` : fenêtre due par paire stratégie × source (`nextWindow` sur la substance, toutes versions), planification quotidienne (`planDue`, 02 h HE), exécution immédiate (`POST /runs`), exécution PubMed (requête élargie de 7 j sur `edat`, bissection au-delà de 10 000 avec exécutions filles, EFetch par lots de 200, réponse brute stockée et hachée), `SearchRecord` dans la transaction même à 0 résultat (DC-M3-03), `literature.run.completed` / `literature.run.failed`, relance d'une exécution en échec (fenêtre prolongée jusqu'à la veille : aucun écart), source manuelle → `manual_pending` + tâche `m3.manual_import` + `M3_LIT_MANUAL_IMPORT`.
- Échéance `M3_LIT_SEARCH_CYCLE` à chaque exécution terminée (jour 0 décalé de `frequencyDays − 7` en attendant une variante de règle : demande `2026-11-29-m3-montage-api` §2) ; cycles précédents satisfaits.
- `CoverageService` (`GET /coverage`) : écarts par source dotée d'une requête, union des écarts ; aucun écart sur 2 ans simulés (changement de version, échecs relancés).
- Passe quotidienne `M3DailyProcessorService` (activation, relance automatique ≤ 3 tentatives, planification, crochet de début de mois) ; travailleur : `apps/worker/src/m3/scheduler.ts` (BullMQ répété à 02 h HE, `InlineM3Scheduler`).
- Test du dépôt PostgreSQL (`test/m3/m3-prisma-store.test.ts`).

## Non publié — [M3-04] Connecteur PubMed

- Interface `PubmedConnector` ; `EutilsPubmedConnector` (ESearch avec historique et `datetype=edat`, EFetch XML en POST par lots de 200, `tool`/`email`/`api_key` dans chaque appel, limiteur à fenêtre glissante 8/s avec clé et 2/s sans clé, reprises 429/5xx à 30 s, 2 min, 10 min) ; `createPubmedConnector` **désactivé par défaut** (aucune clé, aucun appel réseau) ; `FakePubmedConnector` (doublure, notices synthétiques).
- Analyseur XML minimal sans DTD ni entité externe ; analyseur XML PubMed (accents, entités, auteurs collectifs, résumé absent ou structuré, rétractation, résumé de congrès, `MedlineDate`) ; fichier fixe synthétique `tests/fixtures/m3/pubmed/efetch-synthetic.xml`.
- `edat` : sémantique non vérifiable (réseau restreint) ; valeur prudente du §11 : requête élargie de 7 j avant `windowFrom` (`PUBMED_EDAT_OVERLAP_DAYS`).
- Travailleur : `apps/worker/src/m3/pubmed/off-peak.ts` (heures creuses du NCBI, exécutions à 02 h HE).

## Non publié — [M3-03] Stratégies versionnées

- Plateforme (`common/platform.ts`), dépôt générique par table (`store/`, en mémoire et PostgreSQL), manifeste applicatif, module Nest `M3LiteratureModule`, fabrique `apps/api/src/modules/m3.ts` (manifeste seul tant que la coquille ne publie pas les services M0 requis).
- `StrategyService` : brouillon (copie d'une version), édition par l'auteur seulement, termes et requêtes (empreinte SHA-256), aperçu du nombre PubMed, différences, soumission (catégories `inn`, `indexed_term`, `brand_name`, `drug_class` ; une requête par source active non manuelle ; fréquence ≤ 14 j ou justification), refus, approbation par le `pv_head` (e-sign `approved`, signataire ≠ auteur, `TPL-M3-STRATEGY`, `literature.strategy.approved`, `M3_LIT_STRATEGY_REVIEW`), activation à `effectiveFrom` et retrait de la version précédente la veille, revue « sans changement » signée.
- Migration `m3_03_strategy_soft_delete` : suppression logique des termes et requêtes d'un brouillon ; termes et requêtes figés hors brouillon (déclencheur).
- Écart : route locale `POST /strategies/:id/sign-challenge` (convention `EsignProof`), absente du catalogue `M3_ROUTES`.
