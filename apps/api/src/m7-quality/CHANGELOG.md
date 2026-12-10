# Journal des modifications — M7 qualité et validation (`apps/api/src/m7-quality`)

## Non publié — Correctif : signatures des changements, déviations et CAPA ; jour 0 des CAPA

- Signatures `approved` réalisables (défaut relevé par `pnpm demo:enrich`) : M7 déclare ses règles
  d'instantané à `@biovigil/esign` au démarrage (`common/signing-rules.ts`, comme M1 à M5) et
  expose les défis `POST /changes/:id/sign-challenge`, `/deviations/:id/sign-challenge`
  (`decision` : `capa_required`, `closed_no_capa`, `closed`, `approve_planned`) et
  `/capas/:id/sign-challenge` (`in_progress`, `closed`), avec les mêmes contrôles que la transition
  (demandeur exclu, rôle attendu au rang, `m7.quality.close`). Instantané calculé côté serveur ; à
  la transition, son hachage est recalculé et comparé à la signature (REQ-M7-019) : enregistrement
  modifié ou autre entité → `m7.errors.signature_target_mismatch`. Demande
  `docs/contract-requests/2026-12-10-m7-esign.md`.
- `POST /capas` répondait toujours 400 (`errors.deadlines.day0_evidence_required`) :
  `M7_CAPA_PLAN` était planifiée sans preuve du jour 0. Elle passe par `scheduleRule` (jour 0 :
  ouverture de la CAPA, note sans PII ; plafond de la variante « risque 1 GVP » du registre). Le banc
  d'essai exige désormais la preuve du jour 0 comme le moteur réel (`requireDay0Evidence`).
- Écart : les écrans de qualité restent en lecture ; les formulaires de signature viendront avec
  les formulaires d'action (M7-27 à M7-29).

## Non publié — [INT-APP] File des tâches de M7 hébergée par l'API

- `jobs/host.ts` (branchement seulement, décision 2026-11-29b) : file `m7-jobs` (pilote
  `createQueueDriver` de `@biovigil/events`), travaux `m7.reviews.daily` et
  `m7.offline_kit.daily` sur les services de M7, compte de service `svc_m7_quality`
  (`M7_SERVICE_ACCOUNT_ID`) ; `M7_JOBS=off` l'arrête ; non hébergée sous `NODE_ENV=test`. La
  veille des lignes directrices (lecture de pages publiques) n'est pas hébergée.

## Non publié — [M7-27/28/29] Écrans de qualité

- `DossiersService` (`GET /api/v1/m7/dossiers?kind=`) : chaque dossier (système, changement, déviation, CAPA, PNF, formation, fournisseur, audit, inspection, demande d'inspecteur, incident Loi 25, EFVP, activation de continuité) avec état, échéance (échéance ouverte la plus proche du moteur de M0, sinon la date propre), responsable (personne ou rôle) et prochaine action ; incidents réservés aux rôles du registre, sans texte libre.
- Écrans `apps/web/app/[locale]/(quality)/quality` (`/quality`, `/quality/<section>` : validation, changes, deviations, capa, sops, training, suppliers, audits, inspections, privacy, continuity) : tableau des dossiers avec compte à rebours (en retard, aujourd'hui, jours restants), client typé validé par les contrats ; libellés FR et EN (`m7.quality.*`, `m7.errors.*`) ; Playwright + axe-core sans violation en FR et en EN (`tests/e2e/m7-quality.spec.ts`).
- Correctif : les listes renvoyaient `nextCursor: null`, refusé par `pageSchema` (le champ est omis) ; test de conformité des réponses aux schémas des contrats (`contract-conformance.test.ts`).
- Contrats M7 : `M7_DOSSIER_KINDS`, `m7DossierQuerySchema`, `m7DossierSchema`, route `GET /dossiers` ; `documentId` et `ownerId` nullables dans `m7SopSchema` (entrée du catalogue non rédigée).
- Écart : les écrans sont des tableaux de suivi (lecture) ; les formulaires d'action (signer, approuver, consigner) et le mode inspecteur (`apps/web/app/[locale]/inspector/**`) restent à livrer.

## Non publié — [M7-08] Gabarits de validation

- `templates/validation-templates.ts` : les 18 gabarits du §10.1 (plan de validation, risques, URS, protocoles, rapport IQ, matrice, VSR, changement, déviation, CAPA, revue périodique, formation, dossier et réponse d'inspection, EFVP, registre des incidents, trousse de continuité, rapprochement) avec sections, champs fusionnés `m7.*`, sortie et plan de signature ; `toTiptap` (FR et EN, mêmes nœuds que les gabarits de M0 ; filigrane « Copie pour inspection » pour le dossier d'inspection).
- `docs/validation/templates/<code>.<langue>.json` (36 fichiers) générés par `write-templates.ts` ; un test vérifie qu'ils sont à jour.
- Écart : le dépôt des gabarits dans M0 `documents` (types de documents, résolveurs des champs `m7.*`) est à brancher par M0 (les gabarits de `packages/documents/templates` appartiennent à M0).

## Non publié — [M7-09] Inventaire et évaluation des risques ; [M7-12] Exécution OQ/PQ manuelle

- `SystemsService` (`/systems`, `/systems/:id/risk-assessments`) : inventaire (catégorie GAMP, impact GxP, renseignements personnels, région, description, détenteurs du processus et du système distincts ; `validation.system.updated`) ; un changement de catégorie, d'impact, de PII ou de région d'un système validé le remet à `revalidation_required` ; évaluation des risques avec classe calculée (gravité × probabilité × détectabilité ; seuils internes prudents : élevé si gravité 5 ou indice ≥ 45, moyen si ≥ 15) qu'on ne peut pas sous-estimer, et effort de test par classe (`testEffort`).
- `ManualTestsService` (`/manual-tests/executions`) : exécution d'un script OQ ou PQ (◐ `admin_system` : OQ seulement) avec preuves ; échec ou blocage → déviation `validation` ; exécution immuable, revue (`PATCH` vide) par une personne autre que l'exécutant (`verify_second_person`).
- Écart : les seuils de classe de risque sont internes (la spec ne les fixe pas) : à confirmer par l'AQ (QO 4).

## Non publié — [M7-26] Continuité

- `ContinuityService` et `ContinuityController` (`/continuity/...`) : activation N1 à N3, une seule ouverte à la fois (`continuity.plan.activated` / `.deactivated`) ; au retour d'un N2 ou N3, déviation `continuity` ouverte d'office ; saisie rétrospective `retro_entry` vérifiée par une seconde personne (`verify_second_person`) ; rapport de rapprochement signé seulement quand toutes les saisies sont vérifiées (`retro_not_verified`) ; test du plan (`M7_CONTINUITY_TEST`, 365 j ; échec → déviation) ; trousse hors ligne (manifeste daté et haché : formulaires, canaux de repli, liste de travail, PNF ; export audité).
- Travailleur : `apps/worker/src/m7/offline-kit` (export quotidien de la trousse, file `m7-jobs`).
- Contrats M7 : `m7RetroEntryBodySchema`, `m7RetroEntrySchema`, `m7ReconciliationBodySchema`, `m7ContinuityTestBodySchema`, `m7OfflineKitSchema` et 4 routes (`retro-entries`, `verify`, `reconciliation`, `tests`).
- Écarts : le rendu PDF/A chiffré de la trousse attend le rendu de M0 (manifeste JSON seulement) ; la proposition d'activation sur `submission.channel.outage_declared` (flag `m7.continuity.propose_on_outage`) n'est pas encore consommée.

## Non publié — [M7-21] Inspections ; [M7-22] Mode inspecteur ; [M7-23] Tableau GUI-0063

- `InspectionsService` (`/inspections`, `/inspections/:id/requests`, `/inspections/:id/observations`, `/inspector-requests/:id/provide`) : déroulement §3.5 (inspecteurs chiffrés et masqués), demande de l'inspecteur due à 72 h (`M7_INSPECTOR_REQUEST`, rappels +4 h et +24 h, `met` quand fournie), avis de fin : `M7_INSPECTION_RESPONSE` au délai de la lettre ou à 15 j par défaut, `met` par la soumission M6 de la réponse ; chaque observation reçoit une CAPA (risque 1 : 5 j), `inspection.observation.recorded` ; clôture refusée tant qu'une CAPA est ouverte.
- `InspectorService` (`POST /inspections/:id/sessions`, `DELETE /sessions/:id`, `POST /sessions/:id/copies`) : session déléguée à M0 (port `inspectionSessions`) pour un compte `read_only_auditor`, ◐ `qp_rsd` limité aux inspections du BSC ; garde `assertAccess` (lecture seule, périmètre, fenêtre, révocation ; consultation auditée) ; copie conforme avec métadonnées de la version, signatures, historique de la piste d'audit et filigrane « Copie pour inspection — … — date », consignée dans le journal de M0.
- `GvpDashboardService` (`GET /dashboards/gvp`) : indicateurs §9 (délais M1, M2, M3, M5 depuis les échéances de M0 ; PNF de PV en vigueur ; formation avant la date d'effet et désignations clés ; ententes de PV ; systèmes validés ; restauration trimestrielle ; continuité testée ; revues de piste d'audit ; demandes servies en 72 h) avec alerte et risque potentiel indicatif ; mention `m7.gvp.indicative_only`.
- Contrats M7 : `m7InspectorRequestProvideBodySchema`, `m7InspectorCopyBodySchema`, `m7InspectorCopySchema`, routes `POST /inspector-requests/{id}/provide` et `POST /sessions/{id}/copies` ; `alert`, `potentialRisk` et `disclaimerKey` dans `m7GvpDashboardSchema`.
- Écarts : M0 n'expose pas encore de service de sessions d'inspection aux modules : en production l'ouverture est refusée (`session_delegation_failed`, prudent ; demande `2026-11-29-m7-sessions-inspection`). Le tableau est calculé à la demande (projection en lecture des échéances de M0) : aucune table de projection ni tâche `apps/worker/src/m7/kpi`. Les écrans `apps/web/app/[locale]/inspector/**` ne sont pas livrés dans ce lot.

## Non publié — [M7-24] EFVP et communications hors Québec ; [M7-25] Incidents Loi 25 et registre

- `EfvpService` (`/privacy/efvp`, `/privacy/efvp/:id/approve`, `/privacy/transfers`) : questionnaire (`BIO-EFVP-AAAA-NNN`), ◐ `admin_system` limité aux EFVP de systèmes, approbation signée par `privacy_officer` (ou `qa` par délégation, flag prudent) valant consultation du responsable, conclusion adéquate et régime juridique exigés hors Québec, EFVP précédente du même sujet remplacée (`superseded`), `M7_EFVP_REVIEW` (24 mois), `privacy.efvp.approved`. Un flux hors Québec n'est créé et actif qu'avec une EFVP approuvée **et** une entente écrite signée dans M0 (`art17_efvp_required`).
- `IncidentsService` (`/privacy/incidents`, actions `assess`, `notify`, `close`, `/privacy/register/export`) : signalement par tout employé (`BIO-INC-RP-AAAA-NNN`, textes chiffrés par `PiiCrypto`, masqués dans les vues), `retentionUntil` = prise de connaissance + 5 ans, `M7_PRIVACY_INCIDENT_ASSESS` (72 h), confinement, évaluation signée par le responsable (grille art. 3.7), `privacy.incident.serious_harm_assessed` et `M7_PRIVACY_NOTICE` (72 h), avis CAI et personnes (versions signées ; ou motif de report), clôture refusée si le registre (8 éléments, art. 7) est incomplet, export CSV du registre en clair (audité `export`, responsable seulement).
- Gabarits (M7-08, `templates/privacy-notices.ts`) : avis à la CAI (11 éléments, art. 3) et aux personnes (6 éléments, art. 5), FR et EN ; éléments inconnus de BioVigil laissés « à compléter ».
- Plateforme : port `pii` (`PiiCrypto` de M0 ; sans lui, les incidents sont refusés).
- Écarts : l'export du registre est en CSV seulement (le PDF/A attend le rendu de M0) ; les avis à la CAI passent par M6 sur décision du responsable (`viaSubmission`), sans appel automatique à `POST /m6/submissions` dans ce lot.

## Non publié — [M7-20] Revues techniques

- `ReviewsService` et `ReviewsController` (`/periodic-reviews`, `/audit-trail-reviews`, `/access-reviews`, `/restore-tests`) : revue périodique d'un système (intrants agrégés de la période : changements, déviations, incidents système, CAPA ouvertes, incidents de confidentialité, restaurations ; conclusion ; inventaire mis à jour), revue de la piste d'audit avec **vérification serveur** de la chaîne de hachage (`AuditService.verifyChain`) : une rupture ouvre une déviation `system_incident` avec CAPA requise d'office ; revue des accès ; test de restauration (intégrité en échec → déviation). Chaque revue marque `met` l'échéance de son programme (`M7_PERIODIC_REVIEW`, `M7_AUDIT_TRAIL_REVIEW`, `M7_ACCESS_REVIEW`, `M7_RESTORE_TEST`) et replanifie la suivante ; `validation.periodic_review.completed`.
- `restoreStatus` (dernier test réussi, retard au-delà de 90 j) pour le tableau GUI-0063.
- Travailleur : `apps/worker/src/m7/jobs.ts` (file BullMQ `m7-jobs`, `InlineM7Jobs`) et `apps/worker/src/m7/reviews` (formations échues, CAPA à échéance prochaine). **À brancher dans `worker.ts`** par l'orchestrateur : le travailleur n'a pas de registre des modules.
- Écart : les revues périodiques utilisent le délai de 365 j pour toutes les classes de risque (la règle porte la valeur la plus courte, prudent).

## Non publié — [M7-18] Personnel et qualifications ; [M7-19] Fournisseurs, ententes, audits

- `PersonnelService` (`/api/v1/m7/qualifications`) : dossier du personnel (description de tâches, CV, désignation) ; une seule personne responsable de la PV, un seul suppléant et une seule personne qualifiée du RSD en vigueur à une date ; le suppléant n'est pas la personne responsable ; `keyDesignations` (désignations manquantes pour le tableau GUI-0063).
- `SuppliersService` (`/api/v1/m7/suppliers`) : qualification avec entente écrite obligatoire ; hors Québec, flux actif sur une EFVP approuvée (`art17_efvp_required`) ; `M7_SUPPLIER_REVIEW` (365 j, prudent) et, pour une entente de PV (`pv_vendor`, `licensor`), `M7_PV_AGREEMENT_REVIEW` (24 mois).
- `AuditsService` (`/api/v1/m7/audits`, `/audits/:id/findings`) : auditeur d'un audit interne sans rôle de PV (`auditor_not_independent`), CAPA planifiée (30 j) pour chaque constat critique ou majeur, `quality.audit.finding_created`, revue de direction après l'audit seulement.
- `crudController` et `subController` : fabriques de contrôleurs sans route `DELETE`.
- Écart : la CAPA d'un constat est créée dans sa propre transaction, juste avant le constat (constat en ajout seulement).

## Non publié — [M7-16] Bibliothèque de PNF ; [M7-17] Formation

- `SopsService` et `SopsController` (`/api/v1/m7/sops`) : fiche PNF par famille (◐ : `pv_head` PV, `qp_rsd` RSD, `regulatory_affairs` RA, `privacy_officer` RP ; `qa` toutes), `POST /sops/catalogue` (chargement idempotent et audité des 49 PNF du §10.2, `M7_SOP_CATALOGUE` des contrats, statut `planned`), `POST /sops/:id/effective` (version signée dans M0 seulement, `nextReviewAt` = date d'effet + intervalle, `quality.sop.effective`, attributions de formation dans la même transaction).
- `TrainingService` et `TrainingController` (`/api/v1/m7/training`) : matrice rôle × PNF (`training.matrix.updated` ; une ligne retirée est désactivée, aucune suppression physique), attribution automatique à chaque utilisateur d'un rôle exigé, due avant la date d'effet (`M7_TRAINING_BEFORE_EFFECTIVE`, `training.assignment.created`), attestation par la personne formée seulement, signature `acknowledged` (DC-M7-02), quiz réussi à 80 % (interne), échéance marquée `met`, `markOverdue` (`training.assignment.overdue`), blocage optionnel `assertTrained` (flag `m7.training.block_function`).
- Plateforme : port `directory` (utilisateurs actifs par rôle ; production : attributions de rôle en vigueur de M0, demande `2026-11-29-m7-annuaire-roles`).
- Écarts : la spec prévoit un amorçage `packages/db/seeds/m7_sops.ts` ; remplacé par la route auditée `POST /sops/catalogue` (aucune écriture hors audit). Les titres anglais des PNF reprennent le titre français en attendant Biomed. Le blocage des fonctions dans M1 exige que M1 (ou la garde ABAC de M0) appelle `assertTrained` (demande `2026-11-29-m7-blocage-formation`).

## Non publié — [M7-14] Déviations ; [M7-15] CAPA

- `DeviationsService` et `DeviationsController` (`/api/v1/m7/deviations`) : ouverture (`BIO-DEV-AAAA-NNN`, `quality.deviation.opened`, échéance `M7_DEVIATION_INVESTIGATION` de 30 j depuis `detectedAt`), enquête et transitions §3.3 par `PATCH` (cause fondamentale et défaut systémique exigés, conclusion signée `approved` qui marque l'échéance `met`, `closed_no_capa` motivé par l'AQ, `closed` refusé tant qu'une CAPA liée est ouverte), déviation planifiée : `POST /deviations/:id/approve` (AQ, signature, avant application) et `/apply` (refus `planned_deviation_not_approved`). `openFromSystem` pour les incidents système (consommateurs d'événements).
- `CapaService` et `CapaController` (`/api/v1/m7/capas`) : création (`BIO-CAPA-AAAA-NNN` ; issue d'une déviation `capa_required` seulement), `M7_CAPA_PLAN` (30 j ; plafond de 5 j pour un risque 1 GVP), plan approuvé par signature (`met`), mise en œuvre (ouvre `M7_CAPA_EFFECTIVENESS`, 90 j), vérification d'efficacité, clôture par l'AQ avec signature (`quality.capa.closed`) ou réouverture ; `announceDueSoon` (`quality.capa.due_soon`, tâche quotidienne).
- Contrats M7 : `m7DeviationActionParamsSchema`, `m7DeviationActionBodySchema`, route `POST /deviations/{id}/{action}`, champ `appliedAt` de la vue d'une déviation.

## Non publié — [M7-13] Gestion des changements

- `ChangesService` et `ChangesController` (`/api/v1/m7/changes`) : création (numéro `BIO-CR-AAAA-NNN`, garde contre la PII en texte libre), rédaction, analyse d'impact (`PATCH` avec `m7.change.assess`), `POST /changes/:id/impact` (modules des chemins modifiés, REQ des règles d'échéance du registre 04 §2, REQ des tests situés sous ces chemins, tests de régression proposés), actions `submit`, `approve`, `reject`, `verify`, `implement`, `close` (§3.2, `quality.change.status_changed`).
- Approbation : signatures `approved` dans l'ordre `pv_head` (PV touchée), `qp_rsd` (RSD), `privacy_officer` (RP), puis `qa` ; le demandeur ne signe pas sa demande.
- Urgence : `implement` d'un changement `emergency` hors flux → `emergency_implemented` (`m7.change.emergency`), échéance `M7_EMERGENCY_CHANGE_RETRO` marquée `met` par l'approbation rétrospective.
- `verify` refuse si un test des REQ touchés échoue dans la version cible ; `implement` exige une version `validated`.
- Plateforme : port `deadlines` (moteur de M0 vu par le module `m7`) ; services construits par `createM7Services`.
- Écart : la route d'analyse d'impact `POST /changes/{id}/impact` est ajoutée aux contrats M7 (la spec ne la nomme pas ; le §13 la décrit).

## Non publié — [M7] Décisions DECISIONS_2026-11-29b

- Permissions complètes (`conditionalRoles`) déclarées dans le manifeste de l'API.
- Corps de `/vsr/sign` : `m7VsrSignBodySchema` des contrats (plus de schéma local).
- Lecture des versions de documents par `DocumentService.getVersion` (jeton `documents` de M0) : la signature du VSR devient possible en production.
- Classe de conservation `M7_QUALITY_RECORDS_INDEFINITE` inscrite au registre 04 (ligne 166) et déclarée par les contrats.

## Non publié — [M7-10] Versions, barrière de déploiement, VSR

- Module Nest `M7QualityModule` monté par `apps/api/src/modules/m7.ts` (une ligne dans `BUSINESS_MODULES`) ; dépôt générique `M7Store` (mémoire et `PrismaM7Store`).
- `ValidationService` et `ValidationController` (`/api/v1/m7`) : `POST /requirements/sync` (analyseur de `@biovigil/tools-traceability` ; spec mal formée, disparition sans retrait refusées ; `validation.requirement.changed`), `GET /requirements` (couverture), `POST /tests/sync` (REQ inconnu refusé ; cas absents désactivés, sauf OQ/PQ manuels), `POST /releases`, `POST /releases/:id/traceability` (instantané JSON/CSV + SHA-256), `GET /releases/:id/gate`, `POST /releases/:id/vsr/sign`, `POST /connectors/:channel/qualify`.
- Barrière de déploiement **active** : `vsr_not_approved` (`M7_RELEASE_GATE`), `efvp_not_approved` (`M7_EFVP_BEFORE_GO_LIVE` : chaque système à PII de l'inventaire et chaque changement `privacyImpact` de la version exigent une EFVP approuvée et à jour ; inventaire vide = refus), `uncovered_requirements` (aucune dérogation : tout REQ confirmé M0 à M7 doit avoir un test exécutable ; instantané obligatoire), `failing_tests` (échec ou blocage).
- Qualification des connecteurs M6 : jamais automatique ; signature `approved` d'une personne de l'AQ après des exécutions OQ réussies dont elle n'est pas l'exécutante.
- Écarts : le corps de `/vsr/sign` porte `vsrVersionId` en plus de `esign` (le contrat 0.3 ne l'a pas ; demande `2026-11-29-m7-vsr-version`) ; raison `vsr_not_approved` du contrat au lieu de `vsr_missing` (§13) ; JUnit non lu par `/tests/sync` (rapports dans le stockage : lot suivant) ; en production, la lecture des versions de documents attend `DocumentService.getVersion` (signature du VSR refusée d'ici là : valeur prudente) ; classe de conservation locale `M7_QUALITY_RECORDS_INDEFINITE` (QO-64).
