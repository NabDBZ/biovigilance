# Journal des modifications — M1 Cas individuels (ICSR)

Module M1 : `apps/api/src/m1-icsr/**`, `packages/db/schema/m1-icsr.prisma` et migrations `*_m1_*`.

## [M1 fin 2] Lots M1-38, 28, 33, 18, 25, 16, 29, 30, 31, 34, 37, 35 — 2026-12-01

### Ajouté

- **M1-38** `intake/literature/` : `POST /cases/from-literature` (idempotent sur `m3OutcomeId`, jour 0
  imposé, sans descripteurs : intake `incomplete` + tâche, `validity_pending`).
- **M1-28** `nullification/` : défi et signature `approved` de `pv_head`, version `nullification`
  verrouillée, message C.1.11.1 = 1 par le circuit normal, ACK AA → `nullified` ; amendement sans jour 0.
- **M1-33** `m4-bridge/` : `special_situation_flagged` et `quality_issue_flagged` sans PII, `m4NotifiedAt`,
  notification du `qp_rsd` (repli : tâche critique) ; `POST /cases/{id}/flags`.
- **M1-18** `duplicates/` : blocage et score (index aveugles), seuil de revue 50, décision à deux
  personnes dont un `medical_reviewer`, rattachement de l'intake, proposition d'annulation.
- **M1-25** `followup/` : tentatives J+3, J+14, J+28, lettres FR/EN, priorités, arrêt justifié,
  réponse → `followup` ou `amendment`.
- **M1-16** `intake/connectors/` : plainte M4, incident RSD, import E2B (R2/R3) et CIOMS partenaire,
  extrait Canada Vigilance désactivé par défaut (doublure).
- **M1-29** `partners/` : conditions d'entente signées, échanges (retard), `TransferGuard` (aucune PII
  hors Québec sans autorisation), réconciliation et rapport signé.
- **M1-30** `exports/` : CIOMS I (PDF/A, DOCX) et listes linéaires (CSV, PDF/A) par M0 documents, audités.
- **M1-31** `dashboards/` : indicateurs §9.10, prérequis d'inscription BGRPC (REQ-M1-018).
- **M1-34** `auth/`, `rsi/rsi.controller.ts`, `cases/lifecycle.controller.ts` : matrice des rôles,
  garde de chaque endpoint, routes du catalogue manquantes (RSI, indicateurs, exclusion, versions, XML).
- **M1-37** `fallback/` : mode dégradé (épisodes, saisie a posteriori à la date réelle, CIOMS consigné),
  procédure `docs/specs/m1-mode-degrade.md`.
- **M1-35** `common/regulatory-basis.ts` et acceptation `recette` : couverture des REQ, E2D(R1).
- Dépôts PostgreSQL (`store/prisma-fin-stores.ts`, migration `20261201100000_m1_39_fin2_stores`).
- Écrans `/pv/{literature,duplicates,imports,partners,exports,dashboard,settings,fallback}`,
  `/pv/cases/{id}/{nullify,flags,follow-ups,export}` ; récit par l'éditeur TipTap de M0.

### Écarts

- Routes hors catalogue : demande `2026-12-01-m1-fin2-routes.md`.
- CIOMS : PII masquée (prudence) ; veraPDF non exécuté (contrôle pdf-lib seulement).
- Vues SQL matérialisées du tableau de bord non livrées ; envoi E2B vers un concédant non livré.
- Extrait Canada Vigilance non lu depuis l'objet de M5 (aucune API par clé d'objet).

## [M1-32] API agrégée et métriques — 2026-11-29

### Ajouté

- `aggregate/aggregate.service.ts`, `aggregate/aggregate.controller.ts` : `GET /aggregate/cases`
  (DC-M2-03, M2 et M8 : dernière version **verrouillée** à `asOf`, cas créés avant `asOf`,
  période de réception HE, filtre par substance par le référentiel de M0, curseur sur `caseId`,
  sans PII), `GET /metrics/annual-summary` (comptes par produit, présentation, gravité, caractère
  prévu, source, pays, SOC, PT, situation spéciale ; cas annulés exclus), `GET /cases/search`
  (DC-M3-02 : DOI exact, PMID).
- Acceptation `api-agregee.{feature,acceptance.test.ts}` (REQ-M1-010, REQ-M1-029, REQ-M1-032).

### Écarts

- Lecture par balayage des cas (pas de vue SQL matérialisée : lot M1-31) ; `submittedToHcAt` non
  renseigné ; le PMID n'est pas stocké en colonne (recherché dans la citation, lot M1-38).
- Filtre `substanceId` refusé (`INVALID_STATE`) sans résolveur de substances (valeur prudente).

## [M1-20] Poste de travail : API des écrans — 2026-11-29

### Ajouté

- `GET /cases` et `GET /cases/{id}` validés par `caseListResultSchema` et `caseWorkspaceSchema`
  (contrat, nouveaux) : rôle responsable (`ownerRole`) en plus de la prochaine action.
- Démasquage `GET /cases/{id}?unmask=<code>` : motif de `M1_UNMASK_REASONS` (liste provisoire),
  permission `m1.pii.unmask`, audit `view_pii` avec le motif, déchiffrement `display_unmasked`.
- `GET /intakes` (boîte de réception, PII masquée, `dueAt` indicatif calculé par
  `@biovigil/deadlines` sur `M1_HC_SERIOUS_DOMESTIC_ADR_15D`), `GET /messages` (suivi des ACK).
- `internalAeFormSchema` et `causalityAssessBodySchema` versés au contrat (formes réelles des
  corps) ; route `m1SubmitInternalForm` au catalogue.
- Acceptation `poste-de-travail.{feature,acceptance.test.ts}` (REQ-M1-002, 032, 034, 039).

## [INT-D2b] Dépôts PostgreSQL de M1 — 2026-11-29

### Ajouté

- `store/prisma-repository.ts` (`PrismaIcsrRepository`) sur les tables `icsr_*` : intakes, cas,
  versions et toutes les sections (réécriture d'une version brouillon, décisions jamais
  supprimées), RSI (termes figés après activation), conditions d'entente ; erreurs de la base
  traduites (`LOCKED`, `CONFLICT`). `prismaM1Transactions` et `m1TxScope` : les lectures d'un
  service voient ses écritures dans la transaction.
- `submission/prisma-message-store.ts` (`icsr_e2b_message`, `icsr_e2b_ack`) ;
  `meddra/prisma-store.ts` (`meddra_*`, index de lecture par version immuable).
- Migration `20261130000000_m1_27_message_files` : fichiers XML et ACK reliés à `file_objects`
  (WORM), `document_version_id` et `deadline_id` du message, `hc_official_receipt_at` de l'ACK,
  un ACK par fichier.
- Tests PostgreSQL : `store/prisma-repository.db.test.ts` (aller-retour, immuabilité, MedDRA) et
  la démo D2 rejouée sur les dépôts PostgreSQL (`d2-bout-en-bout`, variante « PostgreSQL »).

### Écarts

- `IcsrMedicalHistory`, `IcsrIndication`, `IcsrPastDrug`, `IcsrDeathCause` ne stockent que le LLT :
  PT et SOC des antécédents et indications ne sont pas relus (les réactions les gardent).
- `meddra_version` n'a pas d'instant d'activation : `activatedAt` n'est pas relu.
- Tests PostgreSQL avec M0 simulé : les clés `*_xfk` sont retirées de la base jetable.

## [M1-19b] Endpoints REST du cycle d'un cas — 2026-11-29

### Ajouté

- `cases/cases.controller.ts` (`CasesController`, dans `M1_CONTROLLERS`) : `POST
/intakes/{id}/validity`, `POST /intakes/{id}/link` (`new_case`), `GET /cases` (liste, échéance
  la plus proche, prochaine action), `GET /cases/{id}` (fiche : PII masquée par défaut, index
  aveugles retirés, échéances), `PATCH /cases/{id}/versions/{v}`, `POST …/transition`, `POST
…/triage`, `POST …/sign-challenge`, `POST …/sign`.
- `IcsrRepository.listCases` (liste sans PII).

### Écarts

- `GET /cases` ne filtre que par état (produit, DIN, gravité, partenaire : à faire) ; réponses non
  encore validées par `caseSummarySchema` / `caseViewSchema` (formes de M1-19 différentes).
- `link` en `followup` et `duplicate` : lots M1-18 et M1-25.

## [M1-27] Génération, envoi, ACK, rapprochement — 2026-11-29

### Ajouté

- `submission/e2b-mapper.ts` : version de cas → modèle canonique `@biovigil/e2b` (C, D, E, F, G,
  H ; codes E2B ; dates partielles HL7) sans déchiffrer de PII (champs chiffrés en `MSK`, QO-07).
- `submission/submission.service.ts` (`IcsrSubmissionService`) : génération et validation par
  `buildHcMessage` (profil Santé Canada, `HC_CV_FORMAT` = R2 par défaut, QO-01 ; XSD pour R3),
  XML déposé (WORM) et remis comme version de document ; message précédent `superseded` ;
  signature `submitted` du `pv_head` sur l'instantané du message (INT-04) ; `POST
/api/v1/m6/submissions` par le compte de service de M1 avec l'échéance de 15 jours (INT-02,
  idempotent sur `icsr-message:<id>`) ; abonnements `submission.transmission.sent` (cas
  `submitted`, `icsr.case.submitted`, `M1_HC_ACK_EXPECTED_2BD`), `submission.transmission.failed`
  (tâche critique), `submission.e2b.ack_received` (rapprochement ; AA → `markMet` avec `metAt =
hcOfficialReceiptAt`, INT-03, cas `acknowledged` ; AE/AR → tâche critique, `M1_HC_ACK_REJECT_
RESUBMIT_1BD` plafonnée, cas `submission_rejected`) ; idempotence (livraison au moins une fois).
- `submission/message-store.ts` (port `IcsrMessageRepository`, mémoire), `ports.ts` (client M6,
  dépôt du XML, lecture des ACK), `subscriptions.ts`, `submission.controller.ts` (routes
  `m1GenerateMessage`, `m1GetMessage`, `m1CreateSubmitSignChallenge`, `m1SubmitMessage`, et `GET
/cases/{id}/messages`), `M1IcsrModuleConfig.submission`.
- `CaseService.applySystemTransition` (transition système dans une transaction ouverte) ;
  `M1DeadlineScheduler.markAcknowledged(…, metAt)`.
- Banc D2 en processus (`submission/test-support/bed.ts` : M1 + M6 sur un même cœur) ;
  acceptation `soumission-e2b.{feature,acceptance.test.ts}` de bout en bout sur le simulateur M6
  (AS2 signé et chiffré, MDN, ACK AA/AE/AR) : REQ-M1-002, REQ-M1-019, REQ-M1-037, REQ-M1-039.

### Écarts

- L'ACK est stocké par M6 sous sa forme AS2 chiffrée : M1 ne peut pas relire ACK.B (numéro AER) ;
  il retient le code et la réception officielle portés par `submission.e2b.ack_received`
  (rapprochement par N.1.2 fait par M6). Demande `2026-11-29-m1-m6-ack-payload.md`.
- `GET /messages/{id}/xml` non livré ; `GET /cases/{id}/messages` hors `M1_ROUTES`.
- Destination `LICENSOR` refusée (lot M1-29).

## [M0-59c] Adaptation aux contrats 0.3.0 — 2026-11-29

### Modifié

- `StructuredDescriptors` = `IntakeValidityDescriptors` du contrat ; `TriageInput` reprend `lackOfEfficacyUnusual`, `foreignExclusion`, `brandUnidentified` de `CaseTriageBody`.
- `PARTNER_AWARENESS_STARTS_CLOCK` et `LICENSOR_FOREIGN_PRODUCT_IS_BIOMED` lus dans `M1_FEATURE_FLAGS` (manifeste) ; `M1_LOCAL_FLAG_DEFAULTS` et `M1LocalFlagName` retirés.

## [M1-23] Causalité — 2026-11-29

### Ajouté

- `causality/methods.ts` : OMS-UMC (catégories, aide à la catégorie depuis les critères),
  Naranjo (10 questions, score et catégorie), opinion du déclarant ; possibilité raisonnable
  **prudente** : « unlikely » et « doubtful » seuls valent non, les catégories non classables
  valent oui ; l'évaluateur peut retenir oui contre la méthode, jamais non.
- `causality/causality.service.ts` : matrice produit suspect × réaction (causalité implicite d'un
  cas spontané, évaluations manquantes d'un cas sollicité), proposition sans écriture
  (`m1.assessment.propose`), confirmation (`m1.assessment.confirm`, médecin évaluateur ou
  `pv_head`) dans la version brouillon : couple et source uniques, évaluateur et date tracés,
  audit `update` avant/après, `icsr.case.updated` (section G) ; l'opinion du déclarant suffit à la
  possibilité raisonnable (REQ-M1-008).
- `causality/causality.controller.ts` (`GET`/`PUT …/causality`, `POST …/causality/proposal`) ;
  acceptation `causalite.{feature,acceptance.test.ts}` (REQ-M1-008).

### Écarts

- Corps de `PUT …/causality` étendu (`whoUmc`, `naranjoAnswers`, `reasonablePossibility`
  facultatif) par rapport à `causalityPutBodySchema` ; route `…/causality/proposal` et `GET
…/causality` hors `M1_ROUTES` (demande de contrat). Composant UI `causality-matrix` non livré.

## [M1-24] Récit — 2026-11-29

### Ajouté

- `narrative/template.ts` : gabarit versionné `m1-narrative@1.0.0`, H.1 en anglais et H.5.r en
  français (QO-08), phrases à substitutions depuis les seuls champs structurés sans PII ;
  `docs/templates/m1/narrative.{en,fr}.md` (alignement vérifié par test).
- `narrative/pii-detector.ts` : courriel, téléphone, code postal canadien, NAM, NAS, mention d'une
  date de naissance et valeurs PII connues du cas (déclarants, déchiffrées pour comparaison) ;
  constats `nature@début-fin`, jamais la valeur.
- `narrative/narrative.service.ts` : brouillon EN/FR (libellés MedDRA dans la langue, repli sur le
  code du LLT ; mention « marque non identifiée » du triage reprise), enregistrement dans la
  version brouillon par le service des cas (copie à l'écriture, audit `update` avec la version du
  gabarit, `icsr.case.updated`) après contrôle PII de H.1, H.5.r, H.2 et H.4 ; historique par
  version (empreintes SHA-256) ; version verrouillée immuable.
- `narrative/narrative.controller.ts` (`POST …/narrative/draft`, `PUT …/narrative`,
  `GET /cases/{id}/narrative/history`) ; acceptation `recit.{feature,acceptance.test.ts}`
  (REQ-M1-037, REQ-M1-032).

### Écarts

- L'éditeur TipTap (M0 documents) n'est pas branché : `documentVersionId` est seulement conservé.
- Routes `PUT …/narrative` et `GET …/narrative/history` hors `M1_ROUTES` (demande de contrat).

## [M1-15] Réception : formulaire, courriel, téléphone — 2026-11-29

### Ajouté

- `intake/forms.ts` : formulaire interne d'EI guidé par les 4 critères (tout employé, REQ-M1-034),
  saisie d'un appel (date réelle, formulaire papier saisi a posteriori), saisie d'un courriel ;
  champs PII composés dans le texte libre initial **chiffré** ; indices « critère renseigné »
  (booléens) pour l'audit.
- `intake/reception.service.ts` : `IntakeReceptionService` sur `IntakeService.create` (numéro,
  chiffrement, audit `create`, `icsr.intake.received`) + audit `import` du canal (sans PII) ;
  `POST /intakes` restreint au canal `web_form` pour un acteur sans `m1.intake.import` ; accusé
  `{id, intakeNumber}` seulement (l'employé ne lit ni l'intake ni le cas).
- `intake/mailbox.ts` : relève de la boîte PV (port `MailboxReader` pour Microsoft Graph, P-05) :
  `receivedAt` = date du courriel, MIME et pièces jointes conservés (port
  `IntakeAttachmentStore`, PII), empreinte SHA-256 du `Message-ID` et registre d'ingestion
  (idempotence), message marqué traité après validation, message en échec rejoué, tâche critique
  `pv_head` après 30 min d'échec de lecture.
- `intake/intake.controller.ts` (`POST /intakes`, `/intakes/internal-form`, `/intakes/phone`,
  `/intakes/email`, `/intakes/mailbox/poll`), `intake.providers.ts` (`M1IcsrModuleConfig.intake`),
  `m1-icsr.controllers.ts` (`M1_CONTROLLERS`, à monter par l'intégration) et test d'assemblage
  Nest ; acceptation `reception.{feature,acceptance.test.ts}` (REQ-M1-034, REQ-M1-005,
  REQ-M1-032).

### Écarts

- Routes `/intakes/internal-form`, `/phone`, `/email`, `/mailbox/poll` et leurs DTO hors
  `M1_ROUTES` (demande de contrat). `GET /intakes` (boîte de réception) non livré :
  `IcsrRepository` n'a pas de liste.
- `IcsrIntake` ne porte qu'une pièce jointe (`rawAttachmentId`) : les autres pièces jointes sont
  déposées mais seulement comptées (lien `Attachment` → intake à prévoir avec M0).
- Registre d'ingestion : table à créer (migration hors lot) ; `apps/worker/src/m1/mailbox.ts` et
  l'écran `apps/web/app/[locale]/pv/intake/**` non livrés.

## [M1-14] Changement de version MedDRA — 2026-11-29

### Ajouté

- `meddra/upversion/upversion.service.ts` (`MeddraUpversionService`, REQ-M1-020, QO-09) :
  - échéance `M1_MEDDRA_UPVERSION` ouverte au chargement d'une version plus récente que l'active
    (jour 0 = date de publication MSSO, 60 jours, rappel J-15 à `pv_head`) ;
  - rapport d'impact sans PII : LLT des cas ouverts non courants ou absents dans la version
    cible, PT changés, LLT devenus non courants, RSI actives codées dans une autre version
    (comptes de `meddraActivationResultSchema.impact`) ;
  - activation signée `approved` par `pv_head` (défi sur l'instantané de la version) ; refus d'une
    version plus ancienne que l'active ou déjà active ; l'ancienne reste active jusqu'à la
    signature, puis est désactivée dans la même transaction ; échéances de bascule des versions
    ≤ cible marquées `met` (preuve : signature) ; audit ; `icsr.meddra_version.activated` ;
  - recodage de la version brouillon d'un cas ouvert (LLT encore courants recodés, PT et SOC
    rederivés ; LLT non courants signalés ; verbatim intact) ; versions verrouillées inchangées.
- `meddra/upversion/usage.ts` : port `MeddraUsageSource` (chemins E2B stables des termes codés)
  et `RepositoryMeddraUsageSource` sur le dépôt de M1.
- `meddra/upversion/upversion.controller.ts` : défi, activation, aperçu d'impact, recodage.
- `MeddraStore.listLlts` ; acceptation `meddra-upversion.{feature,acceptance.test.ts}`.

### Écarts

- Routes `GET /meddra/versions/{v}/impact` et `POST /cases/{id}/meddra-recode` absentes de
  `M1_ROUTES` (demande de contrat à rédiger).
- L'énumération des cas ouverts et des RSI (`RepositoryMeddraUsageSource`) vient d'une fonction
  fournie par l'intégration (requête SQL) : `IcsrRepository` n'a pas de liste.

## [M1-13] MedDRA : chargement et recherche — 2026-11-29

### Ajouté

- `meddra/ascii-format.ts` : disposition des fichiers ASCII MSSO (`llt.asc`, `pt.asc`, `hlt.asc`,
  `hlgt.asc`, `soc.asc`, `hlt_pt.asc`, `hlgt_hlt.asc`, `soc_hlgt.asc` ; `mdhier.asc` et
  `meddra_release.asc` facultatifs), champs séparés par `$` ; refus d'une ligne au nombre de champs
  inattendu (numéro de ligne seulement, jamais le contenu).
- `meddra/zip.ts` : lecteur ZIP sans dépendance (stored, deflate, CRC-32).
- `meddra/distribution.ts` : analyse d'une langue, SHA-256 par fichier, contrôle des sommes
  attendues, intégrité référentielle LLT → PT → HLT → HLGT → SOC, chemin primaire de chaque PT
  (multiaxialité), fusion EN/FR (mêmes codes exigés), comptes par niveau (spec §12, contrôle 6).
- `meddra/store.ts` : port `MeddraStore` et dépôt en mémoire (version immuable, une seule active,
  annulation transactionnelle), recherche plein texte insensible à la casse et aux accents.
- `meddra/meddra.service.ts` : chargement versionné (`m1.meddra.load`, admin_system) audité avec
  sommes et comptes, sans activation ; recherche LLT → PT → SOC primaire FR/EN (`m1.meddra.read`),
  hiérarchie, codage dans la version active avec version enregistrée ; LLT non courant refusé pour
  un nouveau codage.
- `meddra/meddra.controller.ts` (`GET /meddra/search`, `GET /meddra/versions`,
  `GET /meddra/llt/{code}/hierarchy`, `POST /meddra/versions`) et `meddra.providers.ts`
  (`M1IcsrModuleConfig.meddra`).
- Jeu **SYNTHETIC — NOT MedDRA** (`meddra/fixtures/synthetic-not-meddra/{29.1,30.0}/{en,fr}`),
  codes `19999xxx`, libellés `SYNTH` ; acceptation `meddra.{feature,acceptance.test.ts}`
  (REQ-M1-020, REQ-M1-021, REQ-M1-043) ; recherche < 300 ms sur 90 000 LLT.

### Écarts

- La spec (§11) ne décrit pas le format des fichiers ASCII : disposition MSSO reprise de la
  documentation de distribution, à confirmer sur les fichiers réels (QO-54) ; encodage UTF-8, repli
  Latin-1 signalé.
- Dépôt SQL (`meddra_*`) non livré : comme `IcsrRepository`, l'implémentation Prisma relève de
  l'intégration. Route `GET /meddra/llt/{code}/hierarchy` absente de `M1_ROUTES`.
- `apps/worker/src/m1/meddra-load.ts` non livré (le travailleur ne peut pas importer `apps/api`).

## [M1-26] Échéances M1 — 2026-11-29

### Ajouté

- `deadlines/m1-deadlines.service.ts` : `M1DeadlineScheduler` (port du triage) sur l'interface
  `DeadlineService` des contrats, vue `m1` (production : `PrismaDeadlineService.forModule('m1')` ;
  tests : simulacre M0-08, même calcul pur) :
  - règles §6 du manifeste (`RULE_CODE` du registre) avec jour 0 = date HE du `day0At` de la
    version (amendement : date de création) ; aucun report (Q-07) ;
  - échanges avec le concédant : délai de l'entente en vigueur plafonné par la valeur prudente
    (2 j grave, 30 j non grave) via `notAfter` ; ponctualité d'un partenaire (indicateur, retard en
    jours civils HE) ;
  - jalons internes J+1, J+10, J+13 en tâches datées rattachées à l'échéance de 15 j ;
  - dérogation `M1_HC_DOWNGRADE_STOP` : défi signé `approved` sur l'instantané de l'échéance et du
    motif, `waive` par `pv_head`, audit sur le cas ;
  - ACK attendu (2 jours ouvrables comptés civils), nouvel envoi après rejet plafonné par
    l'échéance d'origine, `markMet` par M1 (preuve `submission_ack`, INT-03), tentatives de suivi
    (J+3, J+14, J+28), issue de grossesse (+30 j), alerte RSD vers M4 (4 h).
- Tests calendaires (changement d'heure en mars et novembre, fin d'année, 29 février, jour 0 à
  23 h 30 HE, échéance un samedi, suivi le jour même) et acceptation `echeances.{feature,acceptance.test.ts}`.

### Écarts

- Le simulacre `InMemoryDeadlineService` (M0-08) ignore `notAfter` à la planification (le calcul
  pur et `PrismaDeadlineService` l'appliquent) : les tests vérifient l'entrée transmise et
  l'échéance effective par `DeadlineService.compute`.
- `markMet` du contrat ne reçoit pas l'instant officiel de réception (`hcOfficialReceiptAt`,
  INT-03) : `metAt` = maintenant ; à traiter avec M0 pour le lot M1-27.

## [M1-21] Triage et déclarabilité — 2026-11-29

### Ajouté

- `rules/reportability-rules.ts` (pur, version `m1-hc-reportability@1.0.0` tracée dans chaque
  décision, REQ-M1-033) : gravité RAD (E.i.3.2f = grave, QO-03), cas graves canadiens quel que soit
  le caractère prévu, cas étrangers graves et imprévus non exclus par l'Avis 4.3 (produit du
  concédant vendu à l'étranger présumé Biomed, QO-05), manque d'efficacité inhabituel pour tous les
  DIN (QO-23), cas sollicités sans possibilité raisonnable non déclarables (REQ-M1-008), suivis
  importants, amendements et annulations de cas soumis (délais internes), reclassement non grave
  (`M1_HC_DOWNGRADE_STOP`), cas connus seulement par Canada Vigilance (échéance prudente, revue
  manuelle, QO-04), échanges sortants avec le concédant.
- `triage/triage.service.ts` : confirmation humaine (`m1.assessment.confirm`) de la gravité (sans
  déclasser le déclarant), du caractère prévu (proposition RSI recalculée, motif si différent ;
  imprévu sans RSI), du pays (inconnu ⇒ canadien), des situations spéciales ; mention « marque non
  identifiée » au récit ; décisions enregistrées, échéances programmées, audit, `icsr.case.triaged`.
- `triage/scheduler.ts` : port `ReportabilityScheduler` et programmation de base par
  `DeadlineService.schedule` (vue `m1`).
- Matrice exhaustive (48 combinaisons gravité × caractère prévu × pays × source × licence) et
  tests d'acceptation `triage.{feature,acceptance.test.ts}`.

## [M1-22] RSI et monographies — 2026-11-29

### Ajouté

- `rsi/expectedness.ts` (pur) : RSI active en vigueur à une date d'évaluation, proposition du
  caractère prévu par couple (produit suspect ou interactif de Biomed, réaction) : PT listé = prévu,
  PT absent = imprévu, décès non mentionné = imprévu (`FATAL_NOT_LISTED_IS_UNEXPECTED`), aucune RSI
  en vigueur = imprévu (valeur prudente) ; REQ-M1-004.
- `rsi/rsi.service.ts` : création (brouillon), termes, activation signée `approved` (instantané de
  la RSI calculé par M1, contrôle du hachage signé), bornage de la RSI précédente à la date d'effet
  de la nouvelle, refus des chevauchements, termes figés après activation, `icsr.rsi.activated`,
  audit de chaque écriture.

## [M1-19] Service des cas versionné — 2026-11-29

### Ajouté

- `cases/state-machine.ts` : table des 18 transitions du §3.3 (mode manuel, signature, version,
  système ; permission ; contrôles), testée sur les 13 × 13 paires d'états.
- `cases/case.service.ts` : création depuis un intake valide (numéro, C.1.1, C.1.8.1 hérité ou non,
  version 1 `initial`, indicateurs de l'intake), correctif des sections d'une version brouillon (PII
  chiffrées, index aveugles, refus de déclasser la gravité du déclarant, REQ-M1-007), nouvelles
  versions par copie à l'écriture (`followup` avec nouveau jour 0 si renseignement important,
  `amendment` sans jour 0, réouverture d'un cas clos), transitions avec contrôles (champs E2B
  obligatoires, codage MedDRA complet, déclarabilité enregistrée, H.1 et causalité d'un cas
  sollicité, REQ-M1-008, motifs), signatures `reviewed` et `approved` par `EsignService` (défi sur
  l'instantané canonique calculé par M1, jeton OIDC frais avec MFA, contrôle que la signature couvre
  la version actuelle), verrouillage (instantané sans PII haché), transitions système (M6, ACK),
  suivi rattaché depuis un intake.
- `cases/snapshot.ts` : instantané canonique (JCS) sans PII (référence `{"$pii": sha256}`).
- Tests d'acceptation `apps/api/tests/acceptance/m1/cas-et-validite.{feature,acceptance.test.ts}`.

### Écarts avec la spec

- `submission_pending` après approbation : le contrôle « message généré et valide » relève du lot
  M1-27 (génération E2B) ; l'échéance provisoire à la création d'un cas « qui semble grave » relève
  du triage (M1-21) et de M1-26.
- C.1.9.1.r et C.1.10.r (autres identifiants, rapports liés) ne sont pas encore modifiables par le
  correctif de sections (lots M1-18, M1-25) : refus explicite `section_not_available`.

## [M1-17] Validité, jour 0, numérotation — 2026-11-29

### Ajouté

- `validity/criteria.ts` (pur) : 4 critères minimaux appuyés par des descripteurs **structurés**
  (REQ-M1-006 ; groupe de patients refusé), jour 0 = connaissance du dernier critère par Biomed **ou
  par la partie mandatée** (REQ-M1-005, QO-16 : un critère reçu du partenaire est connu depuis
  `partnerReceivedAt`), date civile HE (changement d'heure, fin d'année, 29 février), retard du
  partenaire en jours civils.
- `validity/intake.service.ts` : création d'intake (tout canal, `BIO-INT-AAAA-NNNNNN`, texte libre
  chiffré), contrôle de validité (`valid`, `incomplete` + tâche de suivi, `non_case_information`),
  exclusion `out_of_scope` (medical_reviewer), rattachement à un cas ; machine à états §3.2 ;
  audit (jour 0 et dates d'entrée) et événements `icsr.intake.received|validated|excluded`.
- `numbering/numbering.ts` : `SqlNumberAllocator` (`biovigil_number`, testé sur PostgreSQL),
  `InMemoryNumberAllocator`, C.1.1 `CA-BIOMED-AAAANNNNNN`, C.1.8.1 hérité ou égal à C.1.1.
- Socle du module : `common/` (plateforme sur les interfaces des contrats, UUID v7, temps HE,
  indicateurs à valeur prudente, jetons), `store/` (modèle et dépôt en mémoire transactionnel, mêmes
  invariants que la base), `M1IcsrModule` (Nest, autonome sur `CoreTestingModule`).
- Demande de contrat `docs/contract-requests/2026-11-29-m1-domaine.md`.

## [M1-04] Prisma : messages, ACK, partenaires, RSI, MedDRA — 2026-11-29

### Ajouté

- `m1-icsr.prisma` (section échanges) : `IcsrReferenceSafetyInfo`, `IcsrRsiTerm`, `IcsrExpectedness`,
  `IcsrOtherIdentifier`, `IcsrLinkedReport`, `IcsrDuplicateCandidate`, `IcsrReportabilityDecision`,
  `IcsrFollowUpRequest`, `IcsrE2bMessage`, `IcsrE2bAck`, `IcsrSdeaTerms`, `IcsrPartnerExchange`,
  `IcsrPartnerReconciliation`, `MeddraVersion`, `MeddraLlt`, `MeddraPt`, `MeddraHierarchy`,
  `MeddraTermName`, `MeddraSmqContent` ; relation `IcsrCaseVersion.rsiVersion`.
- Migration `20261129002408_m1_04_exchanges` : 21 clés `_xfk` vers `core` (dont `deadlines`,
  `submissions`, `signatures`, `documents`) ; contrôles (RSI active ⇒ signée, motif obligatoire si la
  décision de caractère prévu diffère de la proposition, décision « déclarable » ⇒ code `M1_*`, message
  `approved_for_submission` et au-delà ⇒ signature `submitted`, entente : DAMM = Biomed, délais ≥ 0,
  demande de suivi close ⇒ réponse ou motif d'arrêt) ; une seule version MedDRA active (déclencheur) ;
  termes d'une RSI activée figés ; caractère prévu et décisions d'une version verrouillée immuables ;
  aucune suppression physique des messages, ACK, échanges, ententes, RSI et décisions ; TRUNCATE
  interdit.
- Tests PostgreSQL `packages/db/test/m1/m1-04-exchanges.test.ts`.

### Écarts avec la spec

- `IcsrReferenceSafetyInfo` reçoit `status` (`draft|active|retired`), `activatedAt` et `createdAt`
  (activation signée, lot M1-22) ; `IcsrSdeaTerms.createdAt` ; `IcsrFollowUpRequest` unique par
  (`caseId`, `attemptNo`) ; `MeddraLlt` et `MeddraPt` reliés à `MeddraVersion`.
- Les références internes à M1 (message remplacé, échange ↔ message et version, candidats doublons ↔
  cas et intake) sont des relations Prisma (contrôlées par `prisma migrate diff`).

## [M1-03] Prisma : entités cliniques + PII — 2026-11-29

### Ajouté

- `m1-icsr.prisma` (section clinique) : `IcsrReporter`, `IcsrPatient`, `IcsrMedicalHistory`,
  `IcsrPastDrug`, `IcsrDeathCause`, `IcsrProduct`, `IcsrDosage`, `IcsrIndication`, `IcsrReaction`,
  `IcsrTest`, `IcsrCausality`, `IcsrNarrative`, `IcsrLiteratureRef`, `IcsrStudy`,
  `IcsrAttachmentLink`, `IcsrCaseFlag` et leurs énumérations.
- Migration `20261129001737_m1_03_clinical` : clés `_xfk` vers `product_presentations`, `products`,
  `users`, `document_versions`, `attachments` ; contrôles (E.i.3.2, G.k.10.r ∈ 1..11, dates partielles,
  codes MedDRA, sources de causalité, H.1 non vide) ; C.2.r.5 au plus une fois par version (déclencheur,
  REQ-M1-037) ; déclencheur `icsr_version_child_guard` sur les 16 tables (INSERT, UPDATE, DELETE refusés
  sous une version verrouillée, petits-enfants compris) ; TRUNCATE interdit.
- `apps/api/src/m1-icsr/crypto/**` : champs PII et masques, index aveugles normalisés (initiales, date
  de naissance, nom du déclarant), codec `IcsrPiiCodec` sur l'interface `PiiCrypto` des contrats
  (portée de chiffrement = le cas, pour la copie à l'écriture et l'effacement cryptographique).
- Tests : aller-retour de chiffrement, canari PII (colonnes stockées, audit), immuabilité en base.
- Paquet de test local `apps/api-m1-harness` (compile, contrôle et teste `apps/api/src/m1-icsr` et
  `apps/api/tests/acceptance/m1` tant que `apps/api` n'est pas sur `main`).

### Écarts avec la spec

- `IcsrPatient.parent` est en `Bytes` (PII chiffrée, `piiPaths` du manifeste) au lieu de `Json` ;
  ajout de `IcsrPatient.hasRecordNumber` (présence d'un numéro D.1.1.x, descripteur structuré non PII).
- `IcsrExpectedness` relève du lot M1-04 (référence à la RSI).

## [M1-02] Prisma : intake, cas, version — 2026-11-29

### Ajouté

- `packages/db/schema/m1-icsr.prisma` (section cœur) : énumérations `IntakeChannel`, `IntakeStatus`,
  `CaseStatus`, `VersionKind`, `VersionStatus`, `ReportType`, `SourceNature`, `SpecialSituation` ;
  modèles `IcsrIntake`, `IcsrCase`, `IcsrCaseVersion` (§5 de la spec).
- Migration `20261129001301_m1_02_core` (générée par `prisma migrate dev --create-only`, puis SQL brut) :
  - clés étrangères vers `core` (`users`, `organizations`, `attachments`, `partners`, `signatures`),
    suffixe `_xfk` (demande `2026-11-29-m1-tests-schema-db.md`) ;
  - contrôles : formats `BIO-INT-AAAA-NNNNNN`, `BIO-ICSR-AAAA-NNNNNN`, C.1.1 `CA-BIOMED-NNNNNNNNNN`
    (REQ-M1-037), `day0_at IS NULL ⇔ kind = 'amendment'` (REQ-M1-015), intake valide ⇒ jour 0,
    verrouillage ⇒ instantané haché, annulation ⇒ motif C.1.11.2 ;
  - immuabilité : `icsr_case_version_immutable` refuse tout UPDATE d'une version verrouillée et tout
    DELETE ; fonction `icsr_assert_version_unlocked(uuid)` réutilisée par les tables rattachées ;
  - aucune suppression physique : déclencheurs `biovigil_forbid_modification` (DELETE, TRUNCATE) et
    `REVOKE DELETE, TRUNCATE` à `biovigil_app` sur les tables racines.
- Tests PostgreSQL `packages/db/test/m1/m1-02-core.test.ts` (base jetable, migrations rejouées depuis
  `0001_core`).

### Écarts avec la spec

- `IcsrCaseNumberSequence` n'est pas créé : la numérotation passe par `biovigil_number('ICSR')` et
  `biovigil_number('INT')` de M0 (table `number_sequences`, transactionnelle, sans trou).
- Ajout de `statusReason` et `updatedAt` à `IcsrIntake`, `updatedAt` à `IcsrCase` ; `currentVersionId`
  unique et relié par une relation Prisma (référence circulaire contrôlée).
