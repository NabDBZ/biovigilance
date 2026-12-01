# Journal des modifications — M6 Soumissions (`apps/api/src/m6-submissions`)

## Non publié

### [INT-FINAL] Règles d'échéance sur la pile réelle

- `M6_PORTAL_PROOF` : preuve consignée en `entity_state` (`transmission:<id>:delivery_proof:<fileId>`).
- `M6_CUTOFF_RISK` : forme `offset_before` (1 jour civil avant l'échéance amont) ; le correctif qui ignorait l'erreur dans `onReceipt` est retiré.

### [M6-28] Tests d'acceptation

- `test/m6/m6-28-acceptance.test.ts` et `tests/acceptance/m6/exigences-confirmees.feature` :
  REQ-M6-004, 020, 026, 027, 031, 033, 034 et 035 (exigences confirmées sans canal automatisé).
  Tous les REQ M6 « confirmé » sont couverts ; REQ-M6-019, 023 et 030 restent « à confirmer ».

### [M6-27] Veille des versions REP

- `RepWatchService` + `RepWatchController` : `GET|POST /rep-versions`, `observe` (veille : base à la
  première observation, alerte et tâche `m6.rep.review_versions` sur changement, rien si inchangé),
  tâche de vérification manuelle. Jamais d'acceptation automatique d'une version.
- Migration `m6_27_rep_versions` (table d'observations en ajout seulement) ; la revue signée du
  rapprochement conserve `review_signature_id` (complément de M6-21).
- Écart : la planification de `M6_REP_VERSION_WATCH` par le moteur de M0 n'est pas branchée (cadence
  assurée par le travailleur : chaque lundi HE).

### [M6-26] Tableau de bord

- `DashboardService` : `GET /dashboard` (§9) ; valeurs vérifiées sur des données synthétiques
  (médiane, taux de rejet, accusés en retard, envois manuels sans preuve, certificats < 60 j,
  envois avant l'échéance amont, canaux en panne). Limite de contrat : sans donnée, les taux valent 0.

### [M6-23] Tableau de suivi (socle des écrans)

- `BoardService` + `DashboardController` : `GET /board` (sections soumissions, transmissions, file,
  demandes de numéro, démarches et certificats, pannes, rapprochements) : état, échéance,
  responsable (§4 : `qp_rsd` pour le BSC) et prochaine action (`m6.board.actions.*`), sans PII.

### [M6-22] Règles d'échéance

- `deadlines/deadlines.service.ts` (`M6DeadlineService`, crochets appelés par la demande, les accusés,
  la consignation manuelle et les envois automatiques) : `M6_CUTOFF_RISK` planifiée à la demande
  (jour 0 = date HE de l'échéance amont, minuit HE, échéance 16 h HE), respectée quand le jour
  réputé de réception est au plus ce jour (lecture du jour 0 de la règle M6 : aucune lecture de
  l'échéance d'un autre module à la clôture) ; `M6_PORTAL_PROOF` respectée au dépôt de la preuve ;
  `M6_SHORTAGES_PASSWORD` replanifiée à chaque réinitialisation consignée.
- Abonnements `m6.cutoff_risk_on_escalation` et `m6.cutoff_risk_on_reminder` : tâche d'alerte
  `m6.fallback.switch` si la soumission n'est pas en file (une par niveau).
- Tests aux limites : 16 h 59 / 17 h 00 HE, fin de semaine, jours fériés `CA_FED` + `ON`.

### [M6-21] Rapprochement et journal

- `ReconciliationService` : passe J-1 (minuit à minuit, heure de l'Est), idempotente par période ;
  anomalies `missing_mdn`, `missing_gateway_ack`, `missing_hc_ack_receipt`, `missing_e2b_ack`,
  `missing_delivery_proof`, `unmatched_acknowledgement` ; tâche de revue (`qa`, échéance
  `M6_RECONCILIATION_DAILY`) et une tâche par anomalie. Revue signée (`reviewed`) :
  `GET /reconciliations`, `POST /reconciliations/{id}/review-challenge` (ajout), `…/review`.
  Écart : pour `unmatched_acknowledgement`, `transmissionId` porte l'identifiant de l'accusé.
- `JournalService` : `GET /transmissions` (filtres, pagination par curseur) et
  `GET /transmissions/export` (CSV neutralisant les formules, PDF par `JournalRenderer` ; doublure
  texte non PDF/A, moteur PDF/A de M0 à brancher) ; export audité avec SHA-256.
- Travailleur : `apps/worker/src/m6/reconcile` (dès 06 h HE, toutes les 15 min).

### [M6-20] Pannes et repli

- `OutageService` + `OutagesController` : `GET|POST /outages`, `PATCH /outages/{id}/close`,
  `POST /transmissions/{id}/fallback`. Déclaration : événement, puis tâche `m6.fallback.switch`
  créée immédiatement (une par soumission) quand l'échéance amont tombe dans moins de 24 h
  (règle `M6_FALLBACK_SWITCH` planifiée). Repli : transmission liée (`fallbackOfId`, `outageId`),
  ancienne annulée avec raison, refusé après le MDN (`RESEND_NOT_ALLOWED`, REQ-M6-011).
- `apps/worker/src/m6` : ordonnanceur léger et passe de repli toutes les 5 min (port vers l'API ;
  non branché dans `WORKER_MODULES` : voir le rapport).
- Banc d'essai : règles M4 chargées (échéances amont synthétiques).

### [M6-19] Télécopieur

- `packages/gateway/src/fax` : interface `FaxTransport` (`DisabledFaxTransport` par défaut,
  `RecordingFaxTransport` d'essai), numéros validés, page de garde sans PII, contrôle du rapport
  de transmission (numéro appelé, pages, résultat). Aucun fournisseur, aucun numéro préréglé.
- Gestionnaire `fax` (tâche `m6.fax.send_manual`) ; envoi par la doublure seulement si
  `m6.fax.provider_enabled` est approuvé et qu'un numéro valide est configuré ; rapport en échec :
  anomalie, transmission laissée en `manual_pending`. Saisie manuelle : preuve `fax_report`
  obligatoire (`FAX_REPORT_REQUIRED`). `PUT /channels/{id}` valide les numéros.

### [M6-18] Portail assisté

- `packages/gateway/src/portal` : profils par autorité (CSPS du BSC : responsable `qp_rsd`,
  représentant officiel ; pénuries : rappel du mot de passe de 90 jours ; INESSS), validation du
  numéro de confirmation, données à copier sans PII. Aucune URL préréglée, aucune saisie
  automatisée.
- `OffCesgChannelService` : gestionnaire `portal` (tâche `m6.portal.record_proof`, échéance
  `M6_PORTAL_PROOF`, fiche des données conservée en WORM, liste de contrôle). `manual-record` sur
  un canal portail exige un numéro de confirmation valide (`CONFIRMATION_NUMBER_REQUIRED`).

### [M6-17] Canal courriel

- `OffCesgChannelService` (branché à l'entrée en `manual_pending`) : `.eml` composé
  (destinataires du canal, corps sans PII, pièces du paquet) et conservé en WORM, Message-ID
  sur la transmission, tâche `m6.email.send_manual`, échéance `M6_PORTAL_PROOF` ; envoi par
  `EmailTransport` **seulement** si `m6.email.enabled` est approuvé, qu'un transport actif est
  branché (aucun en production, QO-52) et que les destinataires sont valides ; preuve `.eml`
  consignée (`manual_recorded`). Réponse automatique rapprochée par In-Reply-To ; alerte unique
  sans réponse après 1 h (`checkEmailAutoReplies`). `GET /transmissions/{id}/assistance`.
- `ChannelConfigService` : `PUT /channels/{id}` (hors mode) pour les destinataires et l'URL du
  portail — vides par défaut, validés, audités (`config_change`).
- Migration `m6_17_transmission_artifact` : `artifact_ref`, `artifact_sha256`.

### [M6-11] Signature et verrouillage du paquet

- `packages/sign.ts` : signature refusée sans validation (`PACKAGE_INVALID_STATE`), avec une
  erreur en attente (`VALIDATION_ERRORS_PENDING`) ou un avertissement non accepté
  (`WARNINGS_NOT_ACCEPTED`) dans la dernière exécution de chaque jeu ; paquet signé immuable
  (import REP, réassemblage, revalidation : `PACKAGE_LOCKED`). Correction après rejet : les XML
  REP sont repris dans la nouvelle version. Conservation WORM par `wormRetainUntil`.
- Écart d'interprétation (INT-04) : une seule signature `submitted` **active** par `Submission` ;
  la version corrigée après un rejet de Santé Canada (ancienne `superseded`) est signée à nouveau
  (§3.4).
- PDF dont la structure n'est pas analysable (aucune page lue) : constat `BV-PDF-UNPARSED`
  (info) au lieu des avertissements de signets et de texte.

### [M6-10] Séquence eCTD

- `POST /packages/{id}/ectd-sequence` : ZIP d'une séquence produite par un outil externe, repris
  tel quel (chaque fichier en WORM, XML REP ajoutés à la racine de la séquence au besoin), puis
  archives et validation.
- Jeu `HC_ECTD` (`bv-1-draft`) : dossier de premier niveau, chemins ≤ 200, séquence attendue
  (`lastSequence + 1`) ; `index.xml`, `index-md5.txt` et module 1 canadien **à confirmer** :
  avertissements tant que `m6.ectd.rules_confirmed` n'est pas approuvé (QO-27), erreurs ensuite.
  `BIOVIGIL_PRE` ne double plus ces contrôles.

### [M6-09] Contrôles PDF

- Jeu `PDF` (`bv-1`) sur chaque PDF du paquet ; version, nombre de pages, signets et texte
  interrogeable consignés dans `m6_package_file`.

### [M6-08] Moteur de règles non-eCTD v5.3

- Jeu `HC_NONECTD` 5.3 (`packages/hc-rules.ts`) : A01, A03 (`A03a`/`A03b`), A08, C05, I10 sur
  l'arborescence assemblée, puis I06, I08, I09, I11 rejouées sur les XML RT et PI.
- `ValidationService` : `POST /packages/{id}/validate` (relecture WORM des fichiers, SHA-256
  contrôlé), `POST /packages/{id}/findings/{fid}/accept` (avertissement seulement, raison,
  `qp_rsd` pour le BSC), `GET /packages/{id}`, `GET /packages/{id}/validation-runs`.
- `newId` : UUID v7 monotone dans une même milliseconde (ordre de création conservé).

### [M6-07] Assembleur de paquet

- `PackageService.assemble` : arborescence `planPackageTree` (dossier de premier niveau,
  séquence `nnnn` en eCTD seulement, noms normalisés), XML RT et PI inclus (`rt-<dossier>.xml`),
  archives déterministes, puis validation par jeux de règles (`PackageRuleset`, exécutions
  enregistrées : `M6ValidationRun`/`M6ValidationFinding`). Réassemblage : nouvelle version
  (`editablePackage`). Paquet sans dossier conservé (décision M4-23).
- `BIOVIGIL_PRE` v1 : chemins et dossier de premier niveau (C05), paquet vide, séquence eCTD
  attendue (`BV-SEQ-01`), XML RT exigé pour `HC_MHPD`/`HC_PDD` (`BV-REP-01`, REQ-M6-001).
- Écart : le manifeste reste un JSON canonique scellé (le PDF/A du manifeste et du rapport
  dépend du moteur de rendu de M0).

### [M6-06] Import et contrôle du XML REP

- `RepXmlService` : `POST /packages/{id}/rep-xml` (RT ou PI déjà téléversé ; SHA-256 contrôlé ;
  XML mal formé refusé `REP_XML_INVALID`) ; constats I06, I08, I09, I11 consignés dans une
  exécution `HC_NONECTD` 5.3 ; champs REP rattachés au paquet ; `software_version` acceptées
  paramétrables (`options.rep.acceptedVersions`, défaut : versions publiées au 2026-11-28).
- `editablePackage` : un paquet assemblé n'est jamais modifié en place ; nouvelle version
  `draft`, l'ancienne `superseded` (aucune suppression physique).

### [M6-03] Profil, contacts, dossiers

- `ProfileService` : `GET|PUT /company-profile` (numéro de compagnie REP, dernier XML CO ; profil
  créé pour `M6_ORGANIZATION_ID`), contacts `POST|PATCH|DELETE /company-profile/contacts`
  (suppression logique motivée) ; coordonnées masquées pour les lecteurs hors RA, PV et RQ
  (`read_only_auditor`) ; audit des contacts par condensés des champs PII seulement ;
  `submission.company_profile.updated`, `submission.contact.changed` (REQ-M6-015).
- `DossierService` : `GET|POST /dossiers`, `GET /dossiers/{id}` (transaction en vol,
  REQ-M6-010), conversion non-eCTD → eCTD seulement ; `POST /dossier-id-requests` refusée à plus
  de 8 semaines du dépôt (`DOSSIER_ID_REQUEST_TOO_EARLY`, REQ-M6-016), tâche et échéance
  `M6_DOSSIER_ID_WINDOW` ; `GET /dossier-id-requests`, `POST /dossier-id-requests/{id}/assign`
  (échéance marquée respectée).
- Dépôt : méthodes de la suite (profil, contacts, dossiers, demandes, validations, pannes,
  rapprochements, accusés non rapprochés) en mémoire et PostgreSQL ; champs REP du paquet.
- Plateforme : `deadlines.schedule|markMet|listForEntity` (règles `M6_*` seulement).

### Décision 2026-11-29-m4-routes-ajoutees §5 (lot M4-23)

- Assembleur : paquet **sans dossier** pour les canaux qui n'en ont pas (`email`, `fax`, `mail`,
  `portal` ; `M6_DOSSIERLESS_CHANNELS`), dossier de tête `sub-<id de la soumission>` ; un paquet
  eCTD ou un canal CESG sans dossier reste refusé (`DOSSIER_NOT_FOUND`).
- `HC_SHORTAGES` admet `email` en repli (QO-45 ; `M6_CHANNELS_BY_AUTHORITY`).
- Compte de service de M4 : `core.deadline.read` (lecture de l'échéance amont avec le contexte de
  l'appelant), accordé dans le jeu `seed/synthetic-cross` (`svc_m4_supply`).

### [M6-12] File d'envoi

- `TransmissionService` (§3.3) : mise en file d'un paquet `signed` (`POST /packages/{id}/transmit`)
  idempotente (clé `submissionId:packageVersion:channel`), contrôle d'intégrité avant la mise en
  file et avant chaque envoi (manifeste scellé + SHA-256 de la charge utile ; refus audité,
  `m6.errors.hash_mismatch`, REQ-M6-037), refus CESG au-delà de 10 Go avec proposition
  `physical_media` (REQ-M6-012) ; une seule transmission **en vol** par dossier, la suivante
  reste `queued` (REQ-M6-010) ; reprises limitées au transport avant réception (3 au plus :
  1, 4, 16 min ; même clé, même paquet), jamais après le MDN ; `checkOverdue` : tâches
  « ESG Help Desk » (MDN) et « écrire au CESG » (ACK HC), **aucun renvoi** (REQ-M6-011) ;
  barrière levée ou bac à sable local seulement, sinon bascule en mode paquet
  (`manual_pending` + tâche) ; annulation motivée.
- `TransmissionsController` : `POST /packages/{id}/transmit`, `GET /transmissions/{id}`,
  `POST /transmissions/{id}/cancel`. Le bac à sable n'est pas exposé par l'API.
- Options du module (`validateM6Options`) : bac à sable désactivé par défaut, boucle locale
  seulement, refusé si `NODE_ENV=production`.

### [M6-04] Démarches externes, barrière du mode direct, demande de soumission

- `EnrollmentService` : registre des démarches externes (`PUT /enrollments/{kind}`, preuves
  exigées pour `test_passed`/`production`, audit, `submission.enrollment.status_changed`) ;
  barrière du mode direct (`evaluateGate`) ; demande RA du mode direct refusée tant que la
  barrière tient (`DIRECT_MODE_BLOCKED`, clé du premier motif, ex.
  `m6.errors.enrollment_not_production` ; refus audité) ; co-approbation QA signée ; données de
  départ idempotentes (démarches `not_started`, canaux `package` désactivés **sans URL**).
- `SubmissionService` — `POST /api/v1/m6/submissions` (INT-02) : comptes de service du module
  source seulement (rôle `svc_<module>_…`, M0-15) ; un utilisateur `regulatory_affairs` ne peut
  demander que pour `sourceModule = m6` ; idempotent sur `sourceModule` + `sourceRef` (condensé du
  corps canonique : relecture `200`, contenu différent `IDEMPOTENCY_CONFLICT`) ; versions figées,
  échéance amont du module source et non close, dossier existant, signature `submitted` M1
  vérifiée (INT-04) ; canal par défaut (CESG → USP ; `HC_CV` → `CVP_AS2` si TPMO en production,
  sinon télécopieur, REQ-M6-024) ; **mode paquet seul actif** ; tâche « Demander un numéro de
  dossier » (REQ-M6-016) ; `submission.request.received`.
- Dépôts : `InMemoryM6Store` (mêmes invariants que la migration) et `PrismaM6Store`.
- Module Nest `M6SubmissionsModule.forRoot({ platform, store })` (non monté dans `main.ts`).
- Écart : `M6_CUTOFF_RISK` n'est pas encore planifiée à la demande (lot M6-22).
