# Journal des modifications — M2 Rapports et signaux (`apps/api/src/m2-safety`)

## Non publié

### Correctifs : évaluation d'un signal et version MedDRA des RSA (2026-12-10)

- `POST /signals/:id/assess` répondait 500 : la **version** reçue (`assessmentDocumentVersionId`)
  était rangée dans `m2_signal.assessment_document_id`, clé étrangère vers `documents(id)`. La
  version est désormais résolue en son **document** M0 (`DocumentVersionPort`, dépôt documentaire
  de M0, lecture contrôlée) ; la version reste dans l'audit. Version inconnue : 400
  `assessment_document_version_not_found`. Aucune migration. Le paquet d'inspection expose la
  version courante du document. Test de la pile réelle : signal validé, évalué puis décidé.
- Compilation d'un RSA sans cas codé : la version MedDRA est lue chez M1 (version active, service
  public en processus) avant l'état tenu par `icsr.meddra_version.activated`, perdu au redémarrage
  de l'API (`meddra_version_unknown`).

### [M2-22] Acceptation (suite)

- `pgr-communications.feature` et son test : REQ-M2-022, 027, 028, 029, 030, 032, 033, 035, 036
  (CSO-tRMP 90 j et 24/30/48 mois, CRPS à 14 j et refus du gabarit, PGR de présentation
  administrative et ICH E2E, engagements en retard, « PGR existant » avant le 2027-04-01,
  sous-traitance et responsabilité des délais, preuve de chaque cycle de veille, mise à jour de
  l'étiquette suivie jusqu'à la clôture du signal) ; `pile-reelle.acceptance.test.ts` (montage réel).
- `docs/validation/m2-trace.csv` : les 36 REQ-M2 sont couverts ; plus aucune dérogation M2.

### [M2-21] Tableau de bord, indicateurs et paquet d'inspection (API)

- `DashboardService` : `GET /dashboard` (compteurs, échéances à 30 j, **dossiers ouverts** avec
  état, échéance la plus proche — à la minute pour les règles en heures —, responsable et
  prochaine action ; mesures étrangères en tête) ; `GET /kpis` (10 indicateurs du §9 en
  numérateur et dénominateur, vérifiés sur un jeu fixe).
- `InspectionPackageService` : `POST /inspection-packages` (index horodaté `TPL-M2-INSPECTION-INDEX`
  des rapports, signaux, mesures, avis, PGR, CRPS, exécutions de veille et réunions de la
  période ; ZIP PDF/A par `ExportService.buildPackage` si le service d'export est monté),
  `GET /inspection-packages/{id}` relu depuis la piste d'audit (`export`, sans PII).

### [M2-20] Communications sur les risques

- `RiskCommunicationService` : `BIO-HPRC-AAAA-NNNN`, jour 0 = accord avec Santé Canada, chemin
  critique S26 (`M2_HC_HPRC_STANDARD` 25 j, `EXPEDITED` 10 j — jours civils tant que
  `m2.hprc.use_business_days` est faux —, `URGENT_48H`), brouillon `TPL-M2-HPRC` « ÉBAUCHE »
  (**refusé pour une communication non approuvée**), cycle §3.8 (révisions motivées, version
  bilingue FR et EN exigée, copies signées `approved` du pv_head après approbation de SC, liste
  de diffusion exigée), diffusion (`safety.risk_communication.disseminated`,
  `M2_HC_HPRC_DISTRIBUTION_14D`), rapport de diffusion à 14 j (`TPL-M2-HPRC-DIST`, groupes,
  méthodes, destinataires ; `safety.risk_communication.distribution_reported`), clôture.
- Endpoints `GET/POST /risk-communications`, `GET/PATCH /risk-communications/{id}`,
  `POST /risk-communications/{id}/draft`, `/sign-challenge`, `/transition`,
  `/distribution-report`.
- Gabarits `packages/documents/templates/m2/hprc/` (le gabarit normalisé de SC reste à importer).

### [M2-18] PGR : registre et documents

- `RmpService` : registre `BIO-RMP-AAAA-NNNN`, versions (`previousVersionId` ; l'ancienne passe à
  `superseded` à l'acceptation de la nouvelle ; préoccupations reprises : présentation
  administrative, REQ-M2-027), préoccupations ICH E2E liées aux signaux, documents générés
  (`POST /rmps/{id}/documents` : ACS `TPL-M2-RMP-CSA`, résumés FR et EN `TPL-M2-RMP-SUMMARY`,
  note au réviseur `TPL-M2-RMP-NTR`, corps `TPL-M2-CSO-TRMP`), machine à états §3.8
  (approbation interne signée `approved` du pv_head sur l'instantané, soumission via M6
  `HC_MHPD` avec les versions signées, clarification `M2_HC_RMP_CLARIFICATION` à 15 j, mise à jour
  `M2_HC_RMP_UPDATE_ON_CHANGE`), `safety.rmp.submitted` / `accepted` ; « PGR existant » si accepté
  avant le 2027-04-01 (C.01.701, texte à confirmer).
- Endpoints `GET/POST /rmps`, `GET /rmps/{id}`, `POST /rmps/{id}/documents`,
  `POST /rmps/{id}/sign-challenge`, `POST /rmps/{id}/transition`, `GET/POST /rmps/{id}/concerns`.
- Gabarits `packages/documents/templates/m2/rmp/` et `cso-trmp/` (FR, EN ; gabarits officiels à
  importer).

### [M2-19] Engagements PGR et CSO-tRMP

- `CommitmentService` : engagements avec règle d'échéance (jour 0 : lettre de conditions pour
  `M2_HC_CSO_*`, acceptation sinon), engagements d'études créés d'office pour un CSO-tRMP
  (24, 30, 48 mois, multisurveillance annuelle), `M2_HC_CSO_TRMP_90D` et
  `M2_HC_CSO_PROPOSED_TC_90D`, révision annuelle `M2_HC_CSO_TRMP_ANNUAL` à l'acceptation, plan
  conjoint (collaborateurs obligatoires, partenaire délégué), preuve exigée pour « terminé »,
  `safety.rmp_commitment.completed` ; tâche de fond `commitments_overdue`
  (`safety.rmp_commitment.overdue`) ; refus de l'ACS pour un CSO-tRMP (données canadiennes).
- Endpoints `GET/POST /rmps/{id}/commitments`, `PATCH /commitments/{id}`.
- Preuve des échéances : nature déclarée par la règle (`evidenceKind`).

### [M2-15] Veille des autorités étrangères

- `ForeignWatchService` : paramétrage (`GET/PUT /foreign-authorities[/:code]` ; cycle ≤ 72 h ;
  désactivation motivée et auditée ; `admin_system` : paramétrage technique, jamais l'activation),
  cycles `M2_FOREIGN_WATCH_CYCLE` par autorité (tâche de revue manuelle pour une autorité sans
  connecteur), connecteurs RSS/Atom et JSON Feed (`connectors.ts`, 3 tentatives à délai croissant
  puis échec consigné et tâche de revue manuelle), filtre par ingrédient actif, boîte de tri
  (`GET /foreign-watch/inbox`, `POST /foreign-watch/inbox/{id}/dismiss`), revue manuelle avec
  preuve (`POST /foreign-watch-runs`), cycles manqués comptés ; chaque exécution crée un
  `M2ForeignWatchRun` et un `SearchRecord` (source `foreign_authority`), même vide ;
  `safety.foreign_watch.completed` ; tâche de fond `foreign_watch_due`.
- Migration `m2_15_foreign_watch_items` : table `m2_foreign_watch_item` (ajout de lignes,
  suppression physique refusée).
- `docs/specs/m2-foreign-sources.md` : 13 autorités amorcées (celles des specs) ; **les 9 autres
  de la liste officielle ne figurent dans aucune spec** et restent à saisir ; aucune URL
  confirmée (toutes les autorités en revue manuelle à l'amorçage).

### [M2] Montage réel dans l'API

- `apps/api/src/modules/m2.ts` (`M2MountModule`) : services du socle par les jetons globaux
  (`PlatformTokensModule`, obligatoires : plus de service « manquant » à l'usage), transactions
  du socle, M6 et M3 en processus (`SubmissionService.request`, `PeriodSummaryService.get`) sous
  le compte de service `svc_m2_safety`, règles de signature des instantanés de M2
  (`common/signing-rules.ts`) déclarées à `@biovigil/esign`.
- `withDay0Evidence` : preuve du jour 0 exigée par le moteur d'échéances réel (note citant la
  règle, l'instant et l'enregistrement M2) ; sans elle, toute planification échouait en production.
- API agrégée de M1 non servie par M1 dans l'API : client HTTP si `M2_M1_BASE_URL`, sinon
  compilation et détection refusées (`m2.errors.m1_not_connected`).
- Acceptation sur la pile réelle : `pile-reelle.acceptance.test.ts`.

### [M2-14] Réunions d'innocuité

- `SafetyMeetingService` : ordre du jour généré (`GET /safety-meetings/agenda` : signaux ouverts,
  en retard, décidés ou clos depuis la dernière réunion), réunion (`POST /safety-meetings`,
  signaux revus tracés à l'audit de chaque signal), cycle `M2_SAFETY_MEETING_CYCLE` (30 j)
  satisfait par la réunion suivante puis replanifié ; procès-verbal `TPL-M2-MINUTES`
  (`POST /safety-meetings/{id}/minutes`, signature `approved` du pv_head, lié à la réunion et aux
  signaux ; `minutesSigned` dans la vue).
- Gabarit `packages/documents/templates/m2/minutes/` (FR, EN).

### [M2-12] Moteur de détection

- `detection/methods.ts` (pur) : seuil de cas, variation de taux par exposition (patients-années
  validées), événements médicaux désignés, situations particulières, PRR (critères d'Evans) et ROR
  (IC 95 % de Woolf) contre la base de fond de M1, revue manuelle ; calculs vérifiés sur un jeu de
  référence.
- `DetectionService` : règles (cadence justifiée ; PRR et ROR refusés tant que
  `m2.detection.disproportionality_enabled` est faux), échéance `M2_SIGNAL_DETECTION_CYCLE`
  (cadence plus courte : plafond), exécutions journalisées avec hachage de l'entrée,
  `safety.detection.completed`, revue PSQ créant les signaux retenus (`aggregate_detection`),
  tâche de fond `detection_due` (règles « toutes substances » sur les calendriers actifs).
- Endpoints `GET/POST /detection-rules`, `GET/POST /detection-runs`, `POST /detection-runs/{id}/review`.
- Limites : une cadence de plus de 30 j garde l'échéance à 30 j (valeur prudente) ; candidats
  immédiats sur `icsr.case.created` (cas fatal ou événement désigné) non branchés : la charge utile
  de M1 ne porte pas la gravité.

### [M2-04] Branchement du travailleur

- `M2JobsService` et `POST /api/v1/m2/jobs/:job/run` (accès `service_account`) : le travailleur
  ordonnance, l'API exécute ; `asr_tick` = `AsrScheduler.tick` (création anticipée, gel à la DLP).

### [M2-13] Consommateurs d'événements

- `consumers/consumers.ts` : `literature.signal_candidate.raised` → signal `literature` ;
  `supply.complaint.adverse_event_detected` → signal `quality_complaint` (substance déduite des
  calendriers de M2 couvrant la présentation) ; `icsr.case.nullified` → trace sur les rapports
  compilés (instantanés intacts) ; `core.deadline.missed` (règle `M2_*`) → tâche
  `m2.deadline.late_justification`. Idempotence : bus `(consommateur, eventId)` et refus d'un
  second candidat pour la même source.
- Déjà branchés par les lots précédents : `core.presentation.din_status_changed` (M2-04),
  `icsr.meddra_version.activated` et `literature.period_summary.ready` (M2-06), accusés de M6
  (M2-10).
- Non traités : `icsr.case.created` / `version_locked` (candidats de détection : M2-12 non livré),
  `regwatch.cv_extract.loaded` (`m2.cvdb.enabled = false`).

### [M2-16] Mesures étrangères (72 h)

- `ForeignActionService` (§3.5, §3.8) : fiche `BIO-FA-AAAA-NNNN`, heure 0 = `awarenessAt`,
  `M2_HC_FOREIGN_ACTION_72H` en heures réelles (heure d'été incluse ; minuterie `dueAt` calculée
  côté serveur), `safety.foreign_action.detected` ; triage par liste fermée (« hors portée » :
  motif, justification, signature, statut `triaged` jusqu'à la contre-signature d'un PSQ) ;
  évaluation PSQ (DIN touchés obligatoires ; BPF ou qualité : tâche `m2.foreign_action.notify_m4`) ;
  avis `TPL-M2-FOREIGN` avec « Décision à venir. », avis combiné (un seul document partagé avec
  l'avis de changement important, une seule soumission) ; dépôt via M6 (justification au-delà de
  72 h ; courriel de secours versé en preuve, `M2_HC_FOREIGN_EMAIL_FALLBACK_ESG`) ;
  `M2_HC_FOREIGN_FOLLOWUP` et tâche de suivi ; formulaire de suivi et clôture.
- Endpoints `/foreign-actions`, `/{id}`, `/sign-challenge`, `/triage`, `/qhp-assessment`,
  `/notice`, `/submit`, `/follow-up`.
- Acceptation : `mesures-etrangeres.feature` (REQ-M2-020, 021, 023, 025, 026).
- Limites : veille des 22 autorités (M2-15) non livrée — les autorités viennent de l'amorçage
  M2-01 ; modification motivée de `awarenessAt` sans endpoint.

### [M2-17] Avis de changement important

- `SignificantChangeService` : création par l'API (`POST /significant-change-notices`, origine
  signal, mesure étrangère, RSA ou autre ; mesures prévues), contenu `TPL-M2-SIGCHANGE` (gabarit
  Biomed versionné `packages/documents/templates/m2/sigchange/`, « à remplacer par le formulaire
  officiel ») à signer `approved` par le pv_head, dépôt via M6 **sans le RSA** (corps strict :
  aucune pièce jointe ; seule la version signée de l'avis), `safety.significant_change.notified` ;
  avis combiné : la mesure étrangère liée (`combinedWithSigChange`) reçoit la même soumission ;
  accusé : `acknowledged`, échéance de 72 h satisfaite (M2-10).
- Gabarits `TPL-M2-FOREIGN` et `TPL-M2-FOREIGN-FU` déposés (`templates/m2/foreign/`, lot M2-16).
- Endpoints `GET /significant-change-notices/{id}`, `POST /significant-change-notices/{id}/document`.

### [M2-11] Registre et cycle des signaux

- `SignalService` (§3.3, §3.8) : création `BIO-SIG-AAAA-NNNN` et `M2_SIGNAL_VALIDATION` (30 j ;
  7 j si enjeu émergent, par le plafond `notAfter`), validation PSQ signée `reviewed` (instantané
  serveur, justification obligatoire, priorité et score de la grille GVP IX, dérogation au score
  tracée), `M2_SIGNAL_ASSESSMENT` (30 j pour toutes les priorités, valeur prudente), évaluation,
  décision signée `approved` avec actions (information du concédant obligatoire si licence
  croisée ; port `LicensingPort`, inconnu = vrai), actions, clôture (aucune action ouverte),
  réouverture ; événements `safety.signal.*`.
- Endpoints `/signals`, `/signals/{id}`, `/sign-challenge`, `/validate`, `/assess`, `/decide`,
  `/close`, `/reopen`, `/actions`.
- Acceptation : `signaux.feature` (REQ-M2-014, 015, 016, 018, 019).
- Limites : le rapport d'évaluation (`TPL-M2-SIG-ASSESS`) n'est pas vérifié signé (lecture d'une
  version par identifiant absente du contrat `DocumentService`) ; restriction ABAC du `qp_rsd`
  aux substances désignées non appliquée (politique de M0).

### [M2-10] Client M6 (soumissions M2)

- `HttpM6SubmissionClient` (`POST /api/v1/m6/submissions`, INT-02 ; corps et réponse validés par
  le contrat de M6) et simulacre `M6SubmissionsFake` (idempotent sur `sourceRef`, mode paquet).
- Soumission d'un RSA sur demande (`POST /reports/{id}/submit`) : demande ouverte, note au
  réviseur signée (`POST /reports/{id}/note-to-reviewer`, gabarit `TPL-M2-ASR-NTR`, `approved`
  pv_head) ; autorité `HC_MHPD`, échéance amont = échéance de la demande ;
  `safety.report.submission_requested`.
- Accusés (`m2.submission_sent`, `m2.submission_receipt_met`, `m2.submission_rejected`) :
  rapport `submitted` puis `acknowledged`, demande `closed`, échéances M2 marquées `met` par M2 à
  la réception officielle ; rejet : échéances ouvertes, tâche critique au pv_head.
- Limite : examens étrangers (`foreignReviewAttachmentIds`) non transmis dans
  `documentVersionIds` (fichiers, pas des versions de documents).

### [M2-09] Demandes de Santé Canada

- `HcRequestService` (§3.2) : registre `BIO-HCR-AAAA-NNNN`, jour 0 = réception, règle selon le
  type (`M2_HC_ASR_REQUEST_DUE`, `_IRSR_DUE`, `_CASE_FORMS_DUE`, `_VANESSA_ORDER_DUE`,
  `_RMP_CLARIFICATION`), échéance de la lettre ou provisoire (30 j ; 15 j pour une clarification de
  PGR) avec tâche `m2.hc_request.obtain_due_date`, avertissement « moins de 30 jours » d'un RSSP
  sans risque grave et imminent avec tâche `m2.hc_request.respond_hearing`, escalade immédiate
  (moins de 10 j ou ordre de la loi de Vanessa), `safety.hc_request.received` ; `PATCH`, lien vers
  le rapport (RSA final → `submission_pending`), création d'un RSSP (`POST /reports`).
- Contrats : `M2_TASK_TYPES` (7 types) déclarés au manifeste de M2.
- Demande de contrat `2026-11-29-m2-echeance-explicite-modifiable` (date confirmée).
- Acceptation : `demandes.feature` (REQ-M2-005, 011).

### [M2-08] Flux RSA : revue, signature, conclusion

- `ReportWorkflowService` (§3.8) : conclusion sur le changement important obligatoire avant la
  revue (« significatif » crée l'avis `BIO-SCN` et l'échéance `M2_HC_SIG_CHANGE_NOTIFY` à 72 h,
  `safety.significant_change.concluded`, sans attendre la fin du RSA ; conclusion non retirable) ;
  `drafting` → `in_review` (version figée par M0, signature `authored`) ; révision commentée
  (signatures invalidées) ; `in_review` → `final` par `reviewed` puis `approved`, signataires PSQ
  (`m2.qhp_roles`) et séparation des tâches bloquante ; version signée verrouillée par M0 ;
  `M2_HC_ASR_FINALIZE_70D` satisfaite ; `safety.report.finalized` et `safety.report.final` ;
  annulation motivée ; soumission refusée sans demande liée (`409`, `m2.errors.asrRequiresRequest`).
- Endpoints `GET /reports`, `GET /reports/{id}` (avec échéances), `/reports/{id}/sign-challenge`,
  `/transition`, `/significant-change`, `/submit`.
- `SignificantChangeService` (socle de M2-17) : création de l'avis depuis un RSA, lecture.
- Acceptation : `rsa.feature` (REQ-M2-003, 004, 005 ; parcours D5 : REQ-M2-001, 007, 020, 034).
- Limites : contrôle « sections vides justifiées » non bloquant (aucune lecture du contenu de
  version dans le contrat `DocumentService`) ; écran `/reports/[id]` reporté au lot M2-21 ;
  transmission M6 au lot M2-10.

### [M2-07] Gabarits RSA, RSSP et note au réviseur

- Gabarits TipTap versionnés dans le dépôt documentaire :
  `packages/documents/templates/m2/asr/{TPL-M2-ASR-CA, TPL-M2-ASR-CA-ADDENDUM, TPL-M2-ASR-NTR,
TPL-M2-IRSR-CA, TPL-M2-LINELIST}.{fr,en}.json` (sections PBRER 1 à 20 et annexe régionale
  canadienne ; RSSP C.01.019 ; note au réviseur ; listings). Gabarits Biomed marqués « à remplacer
  par le formulaire officiel » (P-14, Q-09).
- `reports/merge-fields.ts` : résolution des champs fusionnés depuis le rapport, le dernier
  instantané, l'IBD et la demande liée (tabulations, situations particulières et listing en
  tableaux) ; section sans donnée = « Aucune donnée pour la période ; justification :
  [À JUSTIFIER] » (REQ-M2-007).
- `ReportDocumentService` : `POST /reports/{id}/document` crée le document dans le dépôt de M0
  (source `generated`, plan `authored` pv_specialist → `reviewed` medical_reviewer → `approved`
  pv_head, rattaché au rapport), `compiled` → `drafting`. Rendu DOCX et PDF/A (LibreOffice) de
  rapports fictifs FR et EN testé.
- Limites : champs résolus à la génération par M2 (aucun `MergeFieldProvider` de M2 enregistré
  auprès du registre de M0) ; classement `PV-M2-REPORTS` à créer dans le plan de classement.

### [M2-06] Adaptateur M1 et compilation

- `HttpM1AggregateClient` (`GET /api/v1/m1/aggregate/cases`, DC-M2-03) : requête et pages
  validées par le contrat strict de M1 (un champ hors contrat, PII comprise, est refusé sans être
  recopié), pagination par curseur. Simulacre `M1AggregateFake` (validation de la requête,
  filtre de période, versions verrouillées à `asOf`, pagination, réponse revalidée) : l'API réelle
  (M1-32) n'est pas encore montée ; msw n'est pas une dépendance de `apps/api`.
- `HttpM3LiteratureClient` (`GET /api/v1/m3/period-summary`) et simulacre `M3PeriodSummaryFake` ;
  abonnements `m2.literature_period_summary` (`literature.period_summary.ready`, annonce gardée
  pour l'écran) et `m2.meddra_version_activated`.
- `CompilationService` : instantané haché et reproductible (`asOf` = horodatage de gel ;
  tabulations SOC/PT × gravité × attendu × origine × source, totaux, issues fatales, situations
  particulières, listing sans PII, cumul depuis la 1re période, exposition validée ou « non
  disponible » justifiée, littérature M3 ou « non disponible » avec motif, signaux nouveaux, en
  cours et clos, mesures étrangères, avis, PGR) ; contrôle anti-PII par motifs avant écriture ;
  `safety.report.compiled`. Endpoints `POST /reports/{id}/compile`,
  `GET /reports/{id}/compilation/{snapshotId}` (JSON ; DOCX et PDF/A par le document du rapport).
- Fabrique : clients HTTP sur `M2_INTERNAL_API_URL` (jeton `M2_SERVICE_TOKEN` facultatif).
- Acceptation : `compilation.feature` (REQ-M2-007, 013, 017).

### [M2-05] Jeux d'exposition

- `ExposureService` : import d'un CSV `exposure_import_v1` (fichier WORM de M0, haché ; colonnes
  `din,month,units` + `patients`, `prescriptions` facultatives ; refus global des colonnes
  inconnues et des lignes malformées ou hors période), calcul en patients-années
  (`unités × teneur ÷ DDD ÷ 365,25`), méthode et limites obligatoires, exposition « non
  disponible » (mesure `null`) si une donnée manque (QO-65), validation par le pv_head.
  Endpoints `POST /exposure-datasets`, `GET /exposure-datasets/{id}`,
  `GET /exposure-datasets/template.csv`, `POST /exposure-datasets/{id}/validate`.
- Contrats : `dddValue`, `dddUnit`, `strengthPerUnit` facultatifs à l'import ; deux routes GET.
- Calculs vérifiés sur 3 cas (`exposure.test.ts`, REQ-M2-034).
- Limite : les DIN du CSV ne sont pas rapprochés des présentations (port référentiel absent).

### [M2-04] Planificateur des RSA

- `AsrScheduler` : création anticipée (horizon d'un an) et idempotente des rapports à
  l'approbation du calendrier et à chaque cycle (`BIO-ASR-AAAA-NNNN`, `retentionUntil` =
  création + 25 ans, échéance `M2_HC_ASR_DLP` explicite à la fin de la DLP, `safety.report.scheduled`) ;
  gel passé la DLP (`data_locked`, DLP satisfaite à la fin de la DLP, `M2_HC_ASR_FINALIZE_70D`
  à 70 j, `safety.report.data_locked`) ; `POST /reports/{id}/lock` (pv_head) ; abonnement
  `m2.din_status_schedule` (dormant : maintien ; tous les DIN annulés : plus de nouveau rapport).
- Travailleur : `apps/worker/src/m2/asr-scheduler.ts` (file BullMQ répétée, pilote sans Redis).
  **Non branché dans `worker.ts`** (aucun registre de modules du travailleur).
- Acceptation : `planification.feature` (REQ-M2-009, 010, 012).
- Limites : délai de finalisation de 70 j aussi pour une période de plus de 12 mois (valeur
  prudente, variante non représentable) ; statut des DIN gardé en mémoire du processus (le
  référentiel des présentations n'est pas encore lu par M2).

### [M2-03] Référentiel et calendriers

- Socle du module : plateforme (`M2Platform`, UUID v7, erreurs `m2.errors.*`, audit, outbox,
  JSON canonique), dépôt `M2Store` (en mémoire et PostgreSQL générique piloté par le DMMF :
  dates civiles, horodatages, décimaux, JSON ; contraintes traduites), transactions Prisma,
  module Nest `M2SafetyModule`, fabrique `apps/api/src/modules/m2.ts` (services de M0 par
  `CORE_SERVICE_TOKENS`, service absent = erreur explicite à l'usage), banc d'essai et
  application HTTP de test.
- `ReferenceService` : IBD et preuve (création ou modification auditée), calendriers (contrôle
  `GAP_DETECTED` bloquant, remplacement du calendrier actif), aperçu des périodes
  (`computePeriods`, `findPeriodGaps`), approbation signée `approved` (pv_head) d'un instantané
  calculé côté serveur. Endpoints `/reference-dates/{substanceId}`, `/schedules`,
  `/schedules/{id}/periods`, `/schedules/{id}/sign-challenge`, `/schedules/{id}/approve`.
- Migration `20261129210000_m2_03_schedule_approval` (`approved_at`, `approved_signature_id`).
- Acceptation : `tests/acceptance/m2/calendrier.feature` (REQ-M2-001, 002, 015).
- Écarts : `productIds` du calendrier laissé vide (aucun port référentiel des présentations
  encore branché) ; « 422 VALIDATION » de la spec = `VALIDATION` (400) du socle.
