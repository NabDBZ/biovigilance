# Journal des modifications — M4 (rappels, pénuries, plaintes qualité, substances désignées)

## Non publié

### Correctifs : rapport de rappel à M6 et preuve d'affichage HPS

- `POST /recalls/{id}/hc-reports` ne rend plus 500 : le compte de service `svc_m4_supply` porte
  son rôle propre (M6 en déduit `sourceModule`) ; un refus de M6 devient une erreur typée
  (`M4_SUBMISSION_REFUSED`, `M4_SUBMISSION_UNAVAILABLE`, ou le motif de M6), libellés FR/EN.
- `POST /shortages/{id}/posting`, `/updates/{uid}/posting` et `/discontinuations/{id}/posting` :
  la capture téléversée (`POST /m0/files`) devient une pièce jointe de M0 (auditée) rattachée à
  l'entité ; fichier inconnu : `M4_EVIDENCE_FILE_NOT_FOUND`. Une pénurie peut passer `posted`
  puis `resolved` (REQ-M4-023, REQ-M4-025). Les règles d'affichage (pénuries, cessations)
  admettent la preuve `entity_state` (version 2) : l'affichage HPS n'est pas signé.
- Demande de contrat `docs/contract-requests/2026-12-10-m4-recall-shortage.md`.

### [M4-27] Écrans complets

- `apps/web/app/[locale]/(supply)/m4/**` : formulaires de saisie (plainte `/m4/complaints/new`,
  ERS E4 `/m4/hha/new` avec les 11 rubriques de l'annexe A et la classe proposée, incident RSD
  `/m4/rsd/new`) ; E6 destinataires (`/m4/recalls/{id}/consignees`), E7 prévision
  (`/m4/forecast`), E9 DIN sans vente (`/m4/no-sale`), E10 détail d'un incident
  (`/m4/rsd/incidents/{id}`), E11 feuille d'inventaire avec écart en temps réel (`/m4/rsd/counts`),
  E12 rapport mensuel (`/m4/rsd/monthly/{id}`), E13 destruction, E14 retour, E15 registres (export
  CSV), E16 imports (téléversement multipart, erreurs par ligne, acceptation), E17 paramètres
  (seuils de perte). `DossierSummary` : état, prochaine échéance (compte à rebours à la minute
  pour les règles en heures), responsable et prochaine action. Liens depuis le tableau de bord.
- Client typé `m4Forms` (schémas de `@biovigil/contracts/m4`), libellés `m4.full.*` FR/EN.
- Playwright + axe-core sans violation en FR et en EN (`tests/e2e/m4-screens.spec.ts`).
- Reste : signatures depuis l'écran (défi + réauthentification de M0 puis preuve) pour la
  décision de l'ERS, le gel, l'inventaire et le rapport mensuel ; export PDF/A signé du tableau
  de bord (M0).

### [M4-28] Imports : WORM, multipart, matérialisation, double calcul du rapport mensuel

- Lignes validées en attente conservées en **WORM** (stockage objet de M0, JSON canonique, au
  moins « DLU la plus tardive + 1 an » et « 2 ans », REQ-M4-071) dans `fileRef` ; l'acceptation
  relit l'objet WORM (plus de perte au redémarrage) ; le fichier source d'un dépôt de fichier est
  aussi conservé (identifiants dans l'audit).
- `POST /imports` en **multipart** (`file` CSV ou JSONL + `manifest`) et `createFromFile` (relève
  SFTP) : nom conforme, type, SHA-256 des octets et nombre de lignes contrôlés contre le
  manifeste, `supersedes` résolu par l'empreinte ; même validation que le dépôt JSON.
- Matérialisation de `licensor_supply` (code du concédant → `Partner` par le paramètre
  `m4.import.licensor_codes` ; inconnu : `E_UNKNOWN_LICENSOR`, rejet), `backorders` (client
  inconnu : `E_UNKNOWN_CUSTOMER`) et `inventory_snapshot` (inventaire importé consigné, jamais
  retenu comme inventaire physique signé du rapport mensuel).
- `rsd/monthly/sql-units.ts` : calcul SQL indépendant des mouvements du rapport mensuel et
  comparaison au calcul TypeScript ; test sur base réelle, jeu de référence de 12 mois (§12-2).
- Reste : rapprochement de clôture automatique (`periodClosed`) avec l'inventaire importé.

### [M4-26] Les 4 exigences non couvertes

- REQ-M4-026 : une pénurie confirmée pour un DIN qui fait l'objet d'une décision de cesser la vente
  (ou de motif `discontinuation`) est refusée (`M4_SHORTAGE_IS_DISCONTINUATION`) : régime de la
  cessation (C.01.014.9(5)).
- REQ-M4-034 : avis du ministre art. 60.0.5 (approvisionner tout pharmacien) et 60.1 (substitution)
  consignés comme demandes d'autorité avec leurs effets (exigés) et la fin de l'avis, sans
  échéance (aucune règle au registre) ; aucune réponse attendue.
- REQ-M4-035 : `StakeholderNoticeService` (`POST /stakeholder-notices`) — avis à la RAMQ par M6
  (courriel, adresse à confirmer, QO-45 ; destination `ramq_supply_notice`) et tâches d'avis aux
  grossistes et au CAG (`m4.stakeholder.notify`), idempotent ; permission du dossier visé.
- REQ-M4-053 : abonnement `m4.rsd_licence_final_report` (`homologation.authorization.status_changed`,
  licence connue de M4 passée à `expired` ou `cancelled`) → `M4_RSD_FINAL_REPORT_3M` ; rapport final
  refusé sans inventaire physique (`M4_FINAL_REPORT_COUNT_REQUIRED`) ; échéance `met` à l'envoi.
- Routes du catalogue servies : `POST /authority-requests/{id}/respond` (réponse par M6, échéance
  `met` à l'envoi) et `GET /rsd/loss-thresholds` ; défi de signature d'un seuil
  (`POST /rsd/loss-thresholds/{id}/challenge`). `POST /rsd/loss-thresholds` (sans identifiant)
  reste non servi : la signature lie l'instantané à l'identifiant (forme `/{id}`). Test de
  cohérence routes servies ↔ contrat (`routes-coverage.test.ts`).
- Matrice `docs/validation/m4/tracabilite.md` : 61 / 61.

### [M4-25] Montage complet sur la pile réelle (M4 ↔ M6)

- `modules/m4.ts` : `M4MountModule` — soumissions à M6 par l'API réelle (`M4_M6_BASE_URL` +
  `M4_SERVICE_TOKEN`) ou **en processus** (`SubmissionService` de M6 résolu à l'initialisation,
  compte de service `svc_m4_supply` : `M4_SERVICE_ACCOUNT_ID`, défaut hors production : compte du
  jeu `synthetic-cross`), sinon mode dégradé manuel ; règles de signature des instantanés de M4
  (`common/signing-rules.ts`, `M4_SIGNING_RULES`) déclarées à `@biovigil/esign` ; référentiels de
  M0 branchés (DIN → présentation des imports, substance désignée et teneur en mg, désignations
  RSD d'une personne).
- Corrections révélées par la pile réelle : preuve du jour 0 transmise à chaque échéance (note sans
  PII par défaut, `day0_evidence_required`) ; `biovigil_number($1, $2::integer, $3::integer)`.
- Jeu `seed/synthetic-cross` : licence RSD fictive de Biomed (`M4_FACILITY_LICENCE_ID`), nœud
  `QA-M4-SUPPLY`, classe `M4_SUPPLY_RETENTION_NO_PURGE`.

### [M4-24] Travailleur de M4

- `M4JobsService` et `M4JobsController` (`/api/v1/m4/jobs/...`, permission `m4.job.run`,
  compte de service) : destinataires à relancer et relance consignée (compteur, tâche de M0
  `m4.recall.follow_up`, audit, idempotente par rang ; aucun envoi réel), DIN suivis et
  prévision, installations RSD, inventaire de fin de mois (`M4_RSD_MONTH_END_COUNT`) et brouillon
  du rapport mensuel (une fois par période). Les permissions du domaine sont ajoutées à l'appel
  pour la seule tâche exécutée (piste d'audit au nom du compte de service).
- Travailleur : `apps/worker/src/modules/m4.ts`, une ligne dans `WORKER_MODULES`, file `m4-jobs`
  (relances, prévision, rapport mensuel, relève SFTP) — l'écart « file non branchée » de M4-08 est
  levé.

### [M4-23] Décision sur les routes ajoutées (contrat, conservation, M6)

- Contrat : `M4_ADDED_ROUTES` (35 routes) servies avec `M4_ROUTES` par la fabrique
  `modules/m4.ts` (OpenAPI) ; champs `operationQtyUnits`, `signerPersonId`, `wetInkAttachmentId`
  dans les schémas stricts. Refus métier : 400 `VALIDATION` + `details.reason` (pas de 422).
- Conservation : `M4_SUPPLY_RETENTION_NO_PURGE` inscrite au registre 04 §2 (ligne 167, INT-10)
  et déclarée au manifeste (`M4_RETENTION_CLASSES`).
- M6 : paquet sans dossier pour le courriel (le test D3 de bout en bout ne rattache plus de
  dossier synthétique) ; `svc_m4_supply` (jeu `synthetic-cross`) détient `core.deadline.read` ;
  avis au ministre (`shortage_minister`) envoyé avec l'indice `email` (`HC_SHORTAGES`, QO-45).

### [M4-22] Tests d'acceptation et traçabilité

- 17 fichiers Gherkin (`apps/api/tests/acceptance/m4/*.feature`) et leurs tests exécutables
  (titres identiques, une étiquette `@REQ-M4-NNN` par scénario), dont les jalons **D3** (rappel de
  type I : 24 h, 72 h, lancement bloqué ; en mémoire et de bout en bout avec les services de M6)
  et **D4** (alerte M1 → incident RSD → police 24 h → ministre 72 h, INT-05).
- Matrice `docs/validation/m4/tracabilite.md` (générée) : 57 / 61 exigences couvertes ; non
  couvertes : REQ-M4-026, -034, -035, -053.
- Demande de contrat `docs/contract-requests/2026-11-29-m4-routes-ajoutees.md`.

### [M4-20] Tableau de bord de conformité et file de travail

- `M4DashboardService` : `GET /dashboard` (indicateurs : échéances manquées et dues dans 24 h,
  rappels ouverts, % destinataires avisés et répondants, pénuries, plaintes, incidents RSD, retours
  en quarantaine, fraîcheur des imports ; échéances ouvertes) et `GET /work-items` (route
  ajoutée, schéma `m4WorkItemListSchema`) : chaque dossier ouvert avec son état, sa prochaine
  échéance (`hourly` : compte à rebours à la minute pour 24 h et 72 h), son responsable et sa
  prochaine action ; incidents RSD visibles avec `m4.rsd_incident.read` seulement.
- Écrans (lots M4-17 à M4-19, version de démonstration) : `apps/web/app/[locale]/(supply)/m4` —
  tableau de bord et file de travail (`/m4`), plaintes (`/m4/complaints`), pénuries
  (`/m4/shortages`), incidents RSD (`/m4/rsd`), poste de commande d'un rappel
  (`/m4/recalls/{id}` : échéances avec compte à rebours, rapports à SC, lancement verrouillé sans
  copie des communications). Libellés `m4.json` FR/EN. Playwright + axe-core sans violation (FR,
  EN). À faire : formulaires (triage, ERS, destinataires, qualification, preuves HPS), E4, E6, E7,
  E9, E11 à E17, export PDF/A signé du tableau de bord.

### [M4-04] Pipeline d'import

- `ImportService` : dépôt JSON (`POST /imports`), intégrité (SHA-256 du contenu canonique, unique :
  dépôt idempotent), validation par les schémas de colonnes et contrôles de référence (DIN connu,
  lot inconnu sans expiration, doublon, hors période, **solde négatif par lot et emplacement**) →
  rejet du lot en entier ; avertissements `W_MISSING_WRITTEN_ORDER` (REQ-M4-061) et
  `W_CUSTOMER_TYPE_NOT_PERMITTED` (art. 50) ; acceptation : lots, mouvements (mg calculés),
  clients (contacts chiffrés), prévisions de demande, remplacement (`supersedes`), surveillance de
  l'absence de vente, `supply.import.batch_received` / `batch_accepted`. Contrôleur `/imports`.
- Travailleur : relève SFTP toutes les 15 minutes (`imports-sftp-pickup`, port SFTP).
- À faire : stockage WORM du fichier source (les lignes en attente sont gardées en mémoire du
  processus jusqu'à l'acceptation), multipart CSV, matérialisation de `licensor_supply` (code du
  concédant → Partner), `backorders`, `inventory_snapshot`, rapprochement de clôture.

### [M4-10] Retours et commandes écrites

- `ReturnService` : demande, commande écrite signée `approved` par une personne désignée RQ/RQS
  (art. 92(3), 56 ; conservation 2 ans), autorisation refusée sans commande écrite pour une
  substance désignée (`M4_RETURN_MISSING_WRITTEN_ORDER`, QO-36), réception en présence du RQ/RQS
  avec emballage inviolable, écart ou emballage non intact → incident RSD, quarantaine, décision AQ
  signée (destruction par défaut sans évaluation écrite, REQ-M4-018) ; quantités reçues par lot
  pour la réconciliation des rappels. Contrôleur `/returns`, `/written-orders`.

### [M4-15] Inventaire physique et rapport mensuel RSD

- `RsdMonthlyService` : inventaire physique signé (deux personnes distinctes), génération par
  présentation en **unités et en mg** (QO-35 ; conversion exacte `m4QtyBaseMg`), ouverture =
  inventaire physique du mois précédent sinon théorique, rapport « néant », échéance du 15 (23 h 59
  HE), rattachement des écarts aux incidents, signature `authored` refusée avec un écart non
  rattaché, transmission par M6 (adresse de la SSN), révision versionnée (5 j, QO-35).
- Travailleur : tâche `rsd-monthly` (inventaire le dernier jour du mois, brouillon le 3).
- À faire : double calcul indépendant SQL/TS sur le jeu de référence de 12 mois (§12-2), rapport
  final 85(2) déclenché par `homologation.authorization.status_changed`, export XLSX (M0).

### [M4-16] Destructions et registres RSD

- `DestructionService` : planification, demande signée `authored` par une personne désignée RQ
  ou RQS (contrôle §4-1 par le port `persons`), transmise par M6 (destructions@, mode paquet),
  autorisation ou refus (pièce jointe), exécution refusée sans autorisation
  (`M4_DESTRUCTION_NOT_AUTHORIZED`) ou sans témoin RP/RQ/RQS sur place, RQ/RQS hors site
  (`M4_WITNESS_NOT_QUALIFIED`), déclaration commune `witnessed` avec signature manuscrite
  numérisée exigée (QO-33), échéance de déclaration (24 h), `supply.destruction.recorded` ;
  quantités détruites par lot pour la réconciliation des rappels.
- `RsdRegisterService` : registres des art. 75 à 84 (réceptions, ventes, entreposage, commandes,
  livraisons, pertes explicables, destructions, retours) exportés en CSV horodaté avec SHA-256,
  audit `export` et `supply.register.exported`. PDF/A : à produire par M0 (non fait).

### [M4-12] Prévision des pénuries

- `computeCoverage` (fonction pure, §11.3) : demande = prévision importée sinon moyenne mobile de
  13 semaines (hors échantillons) + commandes en souffrance ; solde projeté avec les réceptions
  planifiées, confirmées ou expédiées ; rupture = première semaine sous le stock de sécurité ;
  signal à 26 semaines ou moins. `ShortageForecastService` (données importées d'un DIN, hors
  quarantaine et retours ; signal enregistré) ; `GET /shortage-signals`.
- Travailleur : tâche quotidienne `shortage-forecast` (06 h 30 HE).

### [M4-13] Pénuries, cessations, absence de vente, demandes des autorités

- `ShortageService` : confirmation (jour 0 = signal, QO-45 ; règle `selectShortageRule`, bascule
  tardive), rejet signé `reviewed`, affichage HPS manuel avec preuve (n° + capture) et raisons FR/EN
  exigées, champs a) à l) prêts à copier, mises à jour (2 j) et fin (2 j, jour 0 = fin réelle) ;
  cessation signée `authored` (12 mois ou 5 jours), affichage, avis au ministre (30 j) par M6
  (adresse prudente QO-45) ; surveillance de l'absence de vente (alerte à 10 mois, échéance 30 j
  après 12 mois) ; demandes RAMQ (24 h) et du ministre (échéance fixée). Contrôleur `/shortages`,
  `/discontinuations`, `/no-sale-watch`, `/authority-requests`.
- À faire : avis aux grossistes, au CAG et à la RAMQ (REQ-M4-035, gabarit livré) ; vérification de
  l'affichage par `regwatch.shortage.detected` (M5) ; DIN `cancelled` (M5).

### [M4-11] Gabarits documentaires

- `documents/templates.ts` : les gabarits du §10 (ERS, FRM-0356 — gabarit Biomed en attendant le
  formulaire officiel, P-14 —, stratégie, lettre de rappel, formulaire de retour, rapport final,
  champs HPS a) à l), avis C.01.014.7 et C.01.014.71, perte ou vol, transaction douteuse, rapport
  mensuel XLSX + PDF en unités et mg, rapport « néant », demande et déclaration de destruction avec
  signature manuscrite numérisée, commande écrite) en FR et en EN ; rendu refusé pour une valeur
  qui ressemble à une PII dans un gabarit sans PII (§12-6).
- `M4DocumentDataService` : FRM-0356 prérempli (`GET /recalls/{id}/frm0356?lang=`) et déclaration
  de perte ou de vol depuis l'incident seulement (`GET /rsd/incidents/{id}/report?lang=`).
- Écart : gabarits en TypeScript dans `apps/api/src/m4-recalls/documents/` et non dans
  `packages/documents/templates/m4/` (paquet de M0 sans sous-chemin d'export pour des gabarits).

### API REST, montage et intégration M6 (lots M4-05 à M4-14, M4-21)

- Contrôleurs `/api/v1/m4` (plaintes, ERS, rappels, destinataires, efficacité, réconciliation,
  rappels simulés, incidents RSD, seuils) ; défis de signature `…/challenge` (instantané calculé
  côté serveur) ; accusé par lien unique public (`POST /recall-acks/{token}`, aucune PII rendue).
  Routes ajoutées au §7 : voir la demande de contrat `2026-11-29-m4-routes-ajoutees`.
- `M4RecallsModule.forRoot` et fabrique `apps/api/src/modules/m4.ts` (une ligne dans
  `BUSINESS_MODULES`) : non monté sans plateforme ni `M4_DEFAULT_FACILITY_LICENCE_ID` ; soumissions
  à M6 par HTTP (`M4_M6_BASE_URL`, `M4_SERVICE_TOKEN`), sinon refusées (mode dégradé manuel).
- Test HTTP (garde de M0, filtre d'erreurs) : 401, 403, 409 `M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY`,
  400 `M4_KNOWLEDGE_AFTER_CREATION`. Test D3 de bout en bout M4 ↔ M6 (services réels de M6 en
  mémoire : demande, assemblage, signature, mode paquet, envoi manuel consigné → échéances `met`).

### [M4-14] Incidents RSD

- `RsdIncidentService` : création (jour 0 à la minute, jamais futur : `M4_KNOWLEDGE_AFTER_CREATION` ;
  découverte antérieure du mandataire = jour 0, QO-34 ; motif au-delà d'une heure d'antériorité) ;
  échéances programmées dès la création (indéterminé : police 24 h, ministre 72 h vol et perte,
  `m4.rsd.treat_undetermined_as_theft`) ; qualification (perte explicable sous un seuil documenté,
  approuvé et en vigueur, sinon `M4_EXPLAINED_LOSS_OVER_THRESHOLD` ; sans seuil : 0, QO-64) ;
  `not_applicable` signé (INT-05) ; rapport de police ; rapport au ministre par le portail SSCP
  (référence et document) ou par M6 en mode paquet (`HC_OCS`, adresses prudentes QO-32) ;
  consignation, enquête, modification, clôture signée ; seuils `authored` (qp_rsd) / `approved`
  (AQ, séparation des tâches). Échéances à déroger listées (dérogation par l'API de M0).
- INT-05 : abonnement `m4.rsd_incident_from_icsr` (`icsr.case.special_situation_flagged` :
  détournement ou contrefaçon d'une substance désignée) → incident `detected` immédiat,
  `knowledge_at = intakeReceivedAt`, idempotent par intake ; plainte triée « substance désignée »
  → incident lié. Jalon **D4** couvert par les tests d'acceptation de M4.
- Écart : la qualification accepte `operationQtyUnits` (base du pourcentage de perte) hors du
  schéma strict ; demande de contrat `2026-11-29-m4-qualification-quantite`.

### [M4-09] Rappel : efficacité, réconciliation, rapport final

- `RecallCloseoutService` : vérifications d'efficacité documentées (REQ-M4-009) ; réconciliation par
  lot (distribué, retourné, détruit, introuvable ; sources des retours et des destructions
  branchées par M4-10 et M4-16) ; rapport final (REQ-M4-010) : tous les destinataires avisés,
  réconciliation figée dans `m4_recall_lot`, puis soumission `final_30d` à M6 ; la fin de type I
  avec non-répondants est refusée sans dérogation (`M4_TYPE1_NON_RESPONDERS`).

### [M4-08] Rappel : destinataires et communications

- `ConsigneeService` : liste générée depuis les ventes importées (ventes, échantillons et envois en
  transit au choix ; aucun oubli ni doublon ; quantités et dates par lot, REQ-M4-014), gel signé
  `approved` (préalable au lancement), avis, accusés, réponses, quantités, relances ; accusé par
  lien unique (jeton aléatoire, aucune PII) ; échéance d'avis aux clients de la classe respectée
  quand **tous** les destinataires sont avisés (REQ-M4-007) ; relance par destinataire
  (`M4_RECALL_FOLLOWUP_NONRESPONDER`, respectée à l'accusé) ; `supply.recall.consignee_updated`.
- Travailleur : file `m4-jobs` (BullMQ, `apps/worker/src/m4/jobs.ts`) et tâche horaire des
  relances (`recall-notices`, 2 j, 5 j, 10 j ; aucun envoi réel). **Aucun registre de modules
  dans le travailleur** : la file n'est pas branchée dans `main.ts` (à faire par l'orchestrateur).

### [M4-07] Rappel : domaine, états, échéances

- `RecallService` : rappel créé à la signature de l'ERS (jour 0 = `decisionAt`), quantités par lot
  depuis les mouvements importés ; échéances `M4_RECALL_HC_INITIAL_24H`, `_HC_STRATEGY_72H` (à la
  minute) et `_COMMS_PRELAUNCH` (échéance = début prévu) ; rapports à Santé Canada demandés à M6
  (`HC_ROEB`, courriel, mode paquet, adresse prudente QO-41 ; idempotents sur `sourceRef`) ;
  l'envoi consigné par M6 (`submission.transmission.sent`) marque l'échéance `met` à l'instant
  prouvé et fait avancer l'état (`hc_notified`, `ready_to_launch`, `final_report_submitted`) ;
  avis aux clients par classe depuis l'envoi du FRM-0356 initial ; communications FR et EN exigées
  pour la copie prélancement ; lancement signé et **bloqué** sans copie transmise
  (`M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY`, 409) ; avis téléphonique exigé pour un type I (QO-41) ;
  fin signée (type I : `M4_TYPE1_NON_RESPONDERS` sans dérogation), rapport final 30 j, clôture,
  annulation motivée, rappel ordonné (24 h), rappel simulé annuel (12 mois, QO Q18).
- Dépôt PostgreSQL : test d'aller-retour sur base jetable.

### [M4-06] ERS

- `HhaService` : création (classe proposée par l'assistant `proposeRecallClass`, REQ-M4-005),
  modification motivée avant décision, décision signée `approved` par le responsable AQ
  (`decidedAt` = instant de la signature = jour 0 du rappel), contrôles : 11 rubriques de
  l'annexe A pour un rappel (REQ-M4-011), justification écrite si le niveau détaillant est exclu
  (REQ-M4-008), date de l'ordre pour un rappel ordonné ; `supply.hha.decided`. Une ERS issue d'une
  plainte la fait passer à `under_hha`.
- Gabarit `m4.hha` : livré avec les gabarits du lot M4-11.

### [M4-05] Plaintes : domaine et API

- Socle du module : plateforme (`common/platform.ts` : UUID v7, erreurs typées `M4_ERROR_REASONS`,
  écriture transactionnelle, audit, outbox `supply.*`, signature d'un instantané calculé côté
  serveur), indicateurs prudents (`common/flags.ts`), numérotation `biovigil_number()`
  (`common/numbering.ts`), échéances (`common/deadlines.ts`), soumissions vers M6 en mode paquet
  (`common/submissions.ts`, INT-02) et destinations prudentes (QO-32, QO-41, QO-45), manifeste
  applicatif avec les types d'entités (`common/manifest.ts`).
- Dépôt générique par table (`store/`) : en mémoire et PostgreSQL (`PrismaM4Store`, conversions
  déduites du DMMF de Prisma).
- `ComplaintService` : réception (jour 0 = `receivedAt`, motif exigé au-delà de 24 h
  d'antériorité), PII chiffrée (`PiiCrypto`) et masquée sans `m4.complaint.unmask_pii`, triage,
  transfert à M1 (`supply.complaint.adverse_event_detected`, même jour 0, sans PII ; échéance
  `M4_COMPLAINT_AE_HANDOFF_1D`), avis et réponse du concédant, CAPA, clôture signée `approved`,
  annulation motivée. Échéances SOP `M4_COMPLAINT_TRIAGE_1BD` et `M4_COMPLAINT_INVESTIGATION_30D`.
- Abonnements : `icsr.case.created` (lien du cas M1), `icsr.case.quality_issue_flagged` (plainte
  `received` liée au cas, idempotente).
- Écarts : numéros `BIO-<PRÉFIXE>-…` sans tiret dans le préfixe (contrainte de
  `biovigil_number`) ; codes « 422 » de la spec rendus en `VALIDATION` (400) faute de code 422 au
  socle ; canal `web` pour une plainte issue de M1 (aucune valeur dédiée dans l'énumération).
