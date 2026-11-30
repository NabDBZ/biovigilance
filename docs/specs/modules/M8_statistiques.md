# M8 — Statistiques et tableaux de bord consolidés

> Version 0.2 — **en vigueur** (construite sur la v0.1 proposée ; validation de Biomed attendue) — 29 novembre 2026. La v0.1 (28 novembre 2026) a été rédigée par l'orchestrateur à la demande de Biomed (`docs/PROMPT_demarrage.md` §3) ; Biomed demande un produit fini : l'orchestrateur autorise la construction sur la v0.1 avec ses valeurs prudentes (seuil de petits nombres 5 appliqué aux exports externes et à `executive_reader` ; études post-commercialisation et de bioéquivalence « non disponible » ; deux rapports mensuels distincts). Registres activés (04 §2 ligne 168, §3.1, §3.3, §7 ; décisions DC-M8-01 et DC-M8-02). Écarts de la construction : voir §17. Gabarit : `annexes/GABARIT_SPEC_MODULE.md`.

| Élément | Valeur |
|---|---|
| Préfixe d'événements | `stats` (en vigueur ; DC-M8-01, `docs/contract-requests/2026-11-28-m8-prefixe-stats.md`) |
| Dossiers | `apps/api/src/m8-stats/**`, `apps/worker/src/m8/**`, `apps/web/app/[locale]/(stats)/**`, `packages/contracts/src/m8/**`, `packages/contracts/src/events/m8.ts`, `packages/contracts/src/deadlines/m8.ts`, `packages/db/schema/m8_stats.prisma`, `packages/documents/templates/m8/**`, `packages/i18n/messages/*/m8.json` |
| Dépend de | M0 (contrats, RBAC, documents, esign, deadlines, export) ; **lecture seule** de M1 à M7 (événements + API d'agrégats) |
| Ne fait jamais | écrire dans une table d'un autre module ; recevoir ou stocker une PII ; recalculer une échéance ; marquer une échéance `met` ; soumettre à une autorité |

## 1. Objectif et périmètre
M8 offre une **vue statistique consolidée** de BioVigil : par produit, teneur et DIN ; par protocole (procédures, veille bibliographique, études et suivi, validation) ; et des **indicateurs de conformité** pour toutes les équipes. Chaque chiffre a une **définition écrite** (formule, source, période, exclusions), affichée dans une infobulle et testée avec un jeu de données fixe. M8 produit des exports (CSV, XLSX, PDF/A), des **instantanés datés et signés** pour les comités, et un **rapport mensuel consolidé** à la direction.
**Hors périmètre** : saisie de données métier (y compris les ventes, importées par M4 §11.3, et l'exposition en patients-années, calculée par M2-05) ; détection de signaux (M2) ; calcul des échéances (M0) ; tableau GUI-0063 détaillé (M7-23, que M8 reprend sans le recalculer) ; tableau des homologations et VAN (M5, que M8 reprend) ; registre des études post-commercialisation et de bioéquivalence (n'existe dans aucun module : QO-M8-02).

## 2. Exigences réglementaires
M8 ne porte **aucune obligation réglementaire nouvelle** : il mesure le respect d'obligations définies ailleurs. Ses exigences sont donc soit **héritées** (la base et la source officielle restent celles du REQ cité, consultées par l'auteur de ce module le 2026-11-28), soit **internes** (fixées par Biomed). Aucune valeur réglementaire n'est codée dans M8 : il lit les `RULE_CODE` et leurs paramètres au registre `04` §2.

| REQ | Exigence (en clair) | Base | Délai ou fréquence | Source | Statut |
|---|---|---|---|---|---|
| REQ-M8-001 | M8 ne traite que des agrégats **sans renseignement personnel** ; aucune PII dans ses tables, journaux, exports ni événements | Loi 25 (minimisation, confidentialité par défaut) — hérité de REQ-M0-058, REQ-M0-063 | permanent | voir M0 §2 (LégisQuébec P-39.1) | hérité |
| REQ-M8-002 | Seuil de **petits nombres** paramétrable : toute cellule d'un export externe ou d'un instantané destiné à un comité dont la valeur est comprise entre 1 et `m8.smallCell.threshold − 1` est masquée (« < N »), avec masquage complémentaire pour empêcher la déduction par différence | Interne (réduction du risque de réidentification ; Loi 25) | à chaque export | — | interne |
| REQ-M8-003 | Chaque indicateur a une **définition écrite versionnée** (formule, source, période, exclusions, unité, propriétaire), approuvée (signature `approved` de `qa`) avant publication et affichée dans une infobulle | Intégrité des données (ALCOA+) — hérité de REQ-M7 (intégrité, PI 041) | à chaque version | voir M7 §2 (PIC/S PI 041) | hérité |
| REQ-M8-004 | Chaque indicateur est **testé** sur un jeu de données synthétique fixe avec valeur attendue ; le test est rattaché à la matrice de traçabilité | Validation du système informatisé — hérité de REQ-M7 (Annexe 11 §4) | à chaque version | voir M7 §2 (GUI-0050 Annexe 11) | hérité |
| REQ-M8-005 | Un **instantané** fige les valeurs, les définitions (version + hachage), les filtres et l'horodatage `asOf` ; il est signé par `@biovigil/esign` et ne peut plus être modifié | Signature électronique et intégrité — hérité de REQ-M0 (signatures) | à la signature | voir M0 §2 | hérité |
| REQ-M8-006 | Le **passage au détail** respecte les droits du module source : M8 ne renvoie qu'un lien vers l'écran du module, qui applique son propre contrôle d'accès | RBAC — hérité de REQ-M0 (contrôle d'accès) | permanent | voir M0 §2 | hérité |
| REQ-M8-007 | Indicateur de **respect des délais réglementaires par règle** (`RULE_CODE`) calculé uniquement à partir des statuts `met`/`missed` des échéances de M0 et de `metAt` (INT-03) | Hérité des REQ portés par chaque `RULE_CODE` (04 §2, colonne REQ) | par période | 04 §2 | hérité |
| REQ-M8-008 | Indicateur d'**exécution de la veille bibliographique** par stratégie, comparé à la fréquence configurée dans M3 (7 j par défaut, 14 j au plus sans justification : QO-22) | Hérité de REQ-M3 (fréquence de la veille, GUI-0102) | par période | voir M3 §2 (GUI-0102) | hérité |
| REQ-M8-009 | Rapport mensuel consolidé à la direction : généré automatiquement, revu, approuvé par signature avant diffusion ; rôle `executive_reader` en lecture seulement | Interne | mensuel (`M8_EXEC_MONTHLY_REPORT`) | — | interne |
| REQ-M8-010 | Toute consultation d'export, création d'instantané, signature et diffusion de rapport est **auditée** (`audit.record`) | Piste d'audit — hérité de REQ-M0 (audit) | permanent | voir M0 §2 | hérité |
| REQ-M8-011 | Les taux d'effets indésirables rapportés à l'exposition indiquent toujours la **méthode et les limites** de l'exposition (source, DDD, période) et « non disponible » plutôt qu'un chiffre estimé sans donnée | Hérité de REQ-M2 (exposition, E2C(R2)) — M2-05 | par calcul | voir M2 §2 (ICH E2C(R2)) | hérité |
| REQ-M8-012 | Reproductibilité : un indicateur recalculé pour le même `asOf` et la même version de définition donne la même valeur | Intégrité des données — hérité de REQ-M7 | permanent | voir M7 §2 | hérité |

## 3. Processus métier
1. **Alimentation** : (a) projections par événements (registre 04 §3, consommateurs idempotents `ProcessedEvent`) pour les compteurs et les états ; (b) lecture périodique des **API d'agrégats** des modules (`asOf` reproductible) pour les ventilations fines (SOC/PT, pays, gravité…) ; (c) les ventes et l'exposition viennent de M4 (import §11.3) et de M2 (jeux d'exposition M2-05) par leurs API.
2. **Calcul** : le moteur pur (`compute(definition, facts, filters, period)`) produit des séries ; aucune donnée personnelle n'entre dans le moteur.
3. **Consultation** : filtres, comparaison de périodes, graphiques, passage au détail par lien vers le module source.
4. **Export** : CSV, XLSX, PDF/A ; contrôle des petits nombres appliqué selon la destination (interne ou externe).
5. **Instantané** : figer → réviser → signer (`approved`) → verrouiller → exporter.
6. **Rapport mensuel** : le 1er du mois, génération du brouillon à partir du gabarit `TPL-M8-EXEC-MONTHLY` → revue (`regulatory_affairs` ou `qa`) → approbation signée → diffusion à `executive_reader`.

**Machine à états — instantané (`M8Snapshot`) et rapport mensuel (`M8ExecReport`)**

| État | Événement | État suivant | Rôle autorisé | Contrôle |
|---|---|---|---|---|
| — | créer | `draft` | `pv_head`, `qa`, `regulatory_affairs`, `qp_rsd` | filtres valides ; définitions `approved` seulement |
| `draft` | figer | `frozen` | créateur | valeurs + définitions + hachage calculés côté serveur |
| `frozen` | soumettre à la revue | `in_review` | créateur | — |
| `in_review` | approuver (esign `approved`) | `signed` | `qa`, `pv_head` (et `regulatory_affairs` pour le rapport mensuel) | signataire ≠ créateur ; jeton OIDC frais |
| `in_review` | renvoyer | `draft` | réviseur | motif obligatoire |
| `signed` | diffuser | `distributed` | `regulatory_affairs`, `qa` | rapport mensuel seulement ; journal de diffusion |
| `signed`/`distributed` | remplacer | `superseded` | `qa` | nouvel instantané lié ; jamais de suppression |

**Machine à états — définition d'indicateur (`M8MetricDefinition`)** : `draft` → `in_review` → `approved` (esign `qa`) → `retired` (une nouvelle version remplace l'ancienne ; les instantanés gardent la version utilisée).

## 4. Rôles et permissions

| Action | `pv_head` | `pv_specialist` | `medical_reviewer` | `qp_rsd` | `qa` | `regulatory_affairs` | `executive_reader` | `read_only_auditor` | `admin_system` | `privacy_officer` | `employee` |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Voir les tableaux (agrégats) | L | L | L | L (RSD, qualité) | L | L | L (petits nombres masqués, `m8.smallCell.applyToExecutive`) | L | — | L | — |
| Passer au détail | selon le module source | idem | idem | idem | idem | idem | — (aucun lien de détail) | selon le module source | — | — | — |
| Exporter (interne) | É | É | — | É | É | É | — | É (audité) | — | — | — |
| Exporter (externe, petits nombres masqués) | É | — | — | É | É | É | — | — | — | — | — |
| Créer / figer un instantané | É | — | — | É | É | É | — | — | — | — | — |
| Signer un instantané | S `approved` | — | — | S `approved` (RSD) | S `approved` | — | — | — | — | — | — |
| Rapport mensuel : réviser / approuver | S `reviewed` | — | — | S `reviewed` (section RSD) | S `approved` | S `authored`/`approved` | L (version approuvée) | L | — | — | — |
| Définitions d'indicateurs : rédiger / approuver | É | — | — | É | É ; S `approved` | É | — | L | — | — | — |
| Paramètres (seuil de petits nombres, calendrier) | — | — | — | — | approuver | — | — | — | proposer (`ConfigChangeRequest`) | approuver (seuil) | — |

## 5. Modèle de données du module
Fichier `packages/db/schema/m8_stats.prisma`. Références au socle par colonnes `…_id` + FK SQL (décision M4-00). **Aucun champ PII.**

| Table | Champs principaux | Contraintes |
|---|---|---|
| `m8_metric_definition` | id, code (`KPI-M8-NNN`), version, title_key, description_fr, description_en, formula (texte + expression machine JSON), source_kind (`event_projection`, `aggregate_api`), source_ref (événements ou endpoint), period_kind, exclusions, unit, dimensions[], owner_role, status (`draft`,`in_review`,`approved`,`retired`), document_version_id (FK `DocumentVersion` : définition signée), test_fixture_ref, hash_sha256 | unique (code, version) ; une seule version `approved` active par code |
| `m8_fact_daily` | id, metric_code, day (date HE), product_id?, product_presentation_id?, substance_id?, rsd_schedule?, partner_id?, protocol_kind?, protocol_ref?, rule_code?, dimension_key (jsonb : ex. `{soc, pt, country, seriousness, source}`), value_num, value_den?, source_event_id? , as_of | index (metric_code, day) ; projection reconstructible (aucune donnée non dérivable) |
| `m8_entity_state` | id, entity_kind (`signal`, `recall`, `shortage`, `rsd_incident`, `complaint`, `authorization`, `capa`, `deviation`, `training_assignment`, `validation_protocol`, `literature_strategy`, `rmp_commitment`, `submission`, `deadline`), entity_id, product_presentation_id?, state, opened_at, closed_at?, attributes (jsonb, sans PII), last_event_id | unique (entity_kind, entity_id) ; état courant pour les « ouverts / fermés » |
| `m8_aggregate_pull` | id, source_module, endpoint, params_hash, as_of, status, row_count, payload_sha256, error_code? | journal des lectures d'agrégats |
| `m8_snapshot` | id, number (`BIO-STAT-AAAA-NNNNNN`), title, kind (`committee`, `exec_monthly`, `adhoc`), filters (jsonb), period_from, period_to, compare_from?, compare_to?, as_of, audience (`internal`,`external`), small_cell_threshold, status, frozen_payload (jsonb), definitions_manifest (jsonb : code, version, hash), hash_sha256, document_id (FK `Document`), created_by, superseded_by_id? | `frozen_payload` immuable après `frozen` (déclencheur) |
| `m8_exec_report` | id, period_month, snapshot_id (FK `m8_snapshot`), document_version_id, status, deadline_id (FK `Deadline`), distributed_at?, distribution_log (jsonb : rôles destinataires, sans courriel personnel) | unique (period_month) actif |
| `m8_export` | id, snapshot_id?, query (jsonb), format (`csv`,`xlsx`,`pdfa`), audience, small_cell_applied, file_object_id (FK `FileObject`), sha256, created_by | audit obligatoire |

Paramètres (`Setting` M0) : `m8.smallCell.threshold` = **5** (valeur proposée par Biomed, à confirmer : QO-M8-01) ; `m8.smallCell.applyToExecutive` = `true` (prudent) ; `m8.smallCell.applyToInternal` = `false` ; `m8.pull.cron` = quotidien 02 h 00 HE ; `m8.exec.reviewerRoles` = `regulatory_affairs`, `qa`.

## 6. Règles d'échéance

| RULE_CODE | Jour 0 | Délai | Forme | Rappels | Escalade | Preuve de respect | Base |
|---|---|---|---|---|---|---|---|
| `M8_EXEC_MONTHLY_REPORT` | 1er du mois (rapport du mois précédent) | 7 jours civils (paramètre ; aligné sur `M5_MONTHLY_REPORT`) | calendar_days | J-2, J0 | `qa` à J+1 | `m8_exec_report.status = signed` (M8 appelle `deadlines.markMet`) | interne |

La signature des instantanés suit `CORE_SIGNATURE_STEP` (M0). M8 ne planifie aucune autre règle.

## 7. API
Toutes sous `/api/v1/m8`. Réponses sans PII. Paramètres de filtre communs : `from`, `to`, `compareFrom`, `compareTo`, `productId`, `presentationId` (DIN), `substanceId`, `rsdSchedule`, `partnerId`, `protocolKind`, `protocolRef`, `ruleCode`, `granularity` (`month` par défaut, `week`, `quarter`), `asOf`.

| Méthode | Chemin | Rôle | Entrée | Sortie | Événements |
|---|---|---|---|---|---|
| GET | `/metrics` | lecteurs (§4) | — | définitions `approved` (code, version, titre, formule, source, période, exclusions) | — |
| GET | `/metrics/:code/series` | lecteurs | filtres | `{definition, series[], comparison?, suppressed: boolean[], asOf}` | — |
| GET | `/dashboards/products` | lecteurs | filtres | tuiles et séries par produit/teneur/DIN (§9 E1) | — |
| GET | `/dashboards/protocols` | lecteurs | filtres | §9 E2 | — |
| GET | `/dashboards/compliance` | lecteurs | filtres | §9 E3 | — |
| GET | `/drilldown/:code` | lecteurs sauf `executive_reader` | filtres + cellule | `{module, href}` (lien vers l'écran du module source ; jamais de données de détail) | — |
| POST | `/exports` | §4 | `{query, format, audience}` | `{exportId, fileUrl}` | `stats.export.generated` |
| POST | `/snapshots` | §4 | `{title, kind, filters, period, compare?, audience}` | instantané `draft` | — |
| POST | `/snapshots/:id/freeze` | créateur | — | `frozen` + hachage | `stats.snapshot.frozen` |
| POST | `/snapshots/:id/sign` | §4 | `{esign: EsignProof}` | `signed` | `stats.snapshot.signed` |
| POST | `/snapshots/:id/supersede` | `qa` | `{reason}` | nouvel instantané lié | `stats.snapshot.superseded` |
| GET | `/exec-reports` · `/exec-reports/:month` | §4 | — | rapports et statut | — |
| POST | `/exec-reports/:month/sign` | §4 | `{meaning, esign}` | statut | `stats.exec_report.approved` (si `approved`) |
| POST | `/exec-reports/:month/distribute` | `regulatory_affairs`, `qa` | — | `distributed` | `stats.exec_report.distributed` |
| POST | `/metric-definitions` · `/:id/submit` · `/:id/approve` | §4 | définition ; `esign` à l'approbation | statut | `stats.metric_definition.approved` |

**API d'agrégats consommées** (existante : `GET /api/v1/m1/aggregate/cases` ; **à créer** par demande de contrat `2026-11-28-m8-api-agregats.md`) : `GET /api/v1/m0/aggregate/{deadlines,signatures,documents}`, `/m2/aggregate/{signals,foreign-actions,risk-communications,rmp-commitments,exposure}`, `/m3/aggregate/{runs,screening}`, `/m4/aggregate/{complaints,recalls,shortages,rsd-incidents,sales}`, `/m5/aggregate/{authorizations,milestones,fees,market}`, `/m6/aggregate/{submissions,acks}`, `/m7/aggregate/{sops,training,deviations,capa,validation,gui0063}`. Contrat commun : sans PII, `asOf` reproductible, comptes par dimensions déclarées, permission technique `stats.aggregate.read` pour le compte de service M8.

## 8. Événements
**Publiés** (préfixe `stats`, traçabilité ; consommateur annoncé : M7 pour la projection de validation) — charges utiles sans PII :

| Événement | Charge utile |
|---|---|
| `stats.export.generated` | `{exportId, format, audience, smallCellApplied, fileSha256}` |
| `stats.snapshot.frozen` | `{snapshotId, number, asOf, hashSha256}` |
| `stats.snapshot.signed` | `{snapshotId, number, signatureId}` |
| `stats.snapshot.superseded` | `{snapshotId, supersededById}` |
| `stats.exec_report.approved` | `{reportId, periodMonth, snapshotId}` |
| `stats.exec_report.distributed` | `{reportId, periodMonth}` |
| `stats.metric_definition.approved` | `{code, version, hashSha256}` |

**Consommés** (abonnements à déclarer : colonne 4 du registre 04 §3.3 pour l'émetteur ; tous existent déjà au registre) :
- M0 : `core.deadline.scheduled`, `core.deadline.met`, `core.deadline.missed`, `core.deadline.waived`, `core.deadline.superseded`, `core.signature.applied`, `core.document_version.status_changed`, `core.presentation.din_status_changed`.
- M1 : `icsr.case.created`, `icsr.case.triaged`, `icsr.case.submitted`, `icsr.case.special_situation_flagged`, `icsr.case.nullified`, `icsr.message.acknowledged`, `icsr.message.rejected`.
- M2 : `safety.signal.detected`, `safety.signal.validated`, `safety.signal.closed`, `safety.signal.reopened`, `safety.foreign_action.detected`, `safety.foreign_action.notified`, `safety.risk_communication.disseminated`, `safety.rmp_commitment.completed`, `safety.rmp_commitment.overdue`, `safety.report.finalized`.
- M3 : `literature.strategy.approved`, `literature.run.completed`, `literature.run.failed`, `literature.article.screened`, `literature.case.handed_off`.
- M4 : `supply.complaint.received`, `supply.complaint.closed`, `supply.recall.decided`, `supply.recall.closed`, `supply.shortage.confirmed`, `supply.shortage.resolved`, `supply.discontinuation.decided`, `supply.rsd_incident.detected`, `supply.rsd_incident.closed`, `supply.rsd_monthly_report.submitted`, `supply.import.batch_accepted`.
- M5 : `homologation.authorization.status_changed`, `homologation.milestone.completed`, `homologation.milestone.slipped`, `homologation.standard_clock.exceeded`, `homologation.report.approved`.
- M6 : `submission.transmission.sent`, `submission.receipt.confirmed`, `submission.ack.received`, `submission.hc.validation_rejected`.
- M7 : `quality.sop.effective`, `quality.deviation.opened`, `quality.capa.closed`, `training.assignment.created`, `training.assignment.completed`, `training.assignment.overdue`, `validation.tests.ingested`, `validation.traceability.generated`.

## 9. Écrans
Tous sous `/[locale]/(stats)/stats/…`. Bandeau de filtres commun ; chaque tuile et chaque axe portent une infobulle « Définition » (formule, source, période, exclusions, version) ; graphiques accessibles (contraste AA, motifs en plus des couleurs, tableau de données équivalent, navigation au clavier).

- **E1 — Produits, teneurs et DIN** : (a) cas d'EI : nombre, gravité, prévu/inattendu, source, pays, SOC/PT, situations spéciales ; tendances mensuelles ; taux pour 1 000 unités vendues et pour 1 000 patients-années (méthode affichée) ; (b) signaux ouverts et fermés, mesures étrangères, communications sur les risques ; (c) plaintes, rappels par classe, pénuries et cessations, incidents RSD (pertes, vols, écarts) ; (d) homologations : statut, écart jalon prévu/réel, normes de service, frais (repris de M5) ; (e) marché : ventes (M4), part du segment générique et inscription RAMQ (M5).
- **E2 — Protocoles** : (a) procédures (PNF/SOP) : version en vigueur, date de revue, personnes formées, en retard, déviations et CAPA rattachées ; (b) veille bibliographique : stratégies par molécule, exécutions réalisées / attendues, articles triés, cas créés ; (c) études et suivi : mesures des PGR (M2) et jalons de M5 ; registre des études post-commercialisation et de bioéquivalence **en attente** (QO-M8-02) ; (d) validation IQ/OQ/PQ : exécution, écarts, couverture des REQ.
- **E3 — Conformité** : respect des délais par `RULE_CODE` ; délai médian jour 0 → réception officielle ; retards et causes ; taux de rejet des accusés ; documents en attente de signature ; préparation à l'inspection (repris du tableau GUI-0063 de M7-23).
- **E4 — Instantanés et rapports** : liste, état, signature, export ; rapport mensuel du mois.
- **E5 — Définitions** : catalogue des indicateurs, versions, approbations, valeur attendue du jeu de test.

**Catalogue initial des indicateurs** (chaque ligne devient une `M8MetricDefinition` ; formule exacte, exclusions et valeur attendue rédigées au lot M8-03 et approuvées par `qa`) :

| Code | Indicateur | Formule (résumé) | Source | Période | Exclusions |
|---|---|---|---|---|---|
| KPI-M8-001 | Cas d'EI reçus | nombre de cas (version initiale) par `day0At` | M1 aggregate | mois | cas annulés (`nullified`), doublons confirmés |
| KPI-M8-002 | Cas graves / non graves | ventilation de 001 par gravité | M1 aggregate | mois | idem 001 |
| KPI-M8-003 | Cas graves inattendus | 001 ∩ grave ∩ inattendu (RSI en vigueur) | M1 aggregate | mois | idem |
| KPI-M8-004 | Cas par source, pays, SOC/PT | ventilation de 001 (MedDRA, version affichée) | M1 aggregate | mois | idem |
| KPI-M8-005 | Situations spéciales | cas portant abus, mésusage, dépendance, surdose, erreur de médication, détournement, manque d'efficacité | M1 aggregate | mois | idem |
| KPI-M8-006 | Taux de déclaration par unités vendues | 001 / unités vendues (M4, hors échantillons) × 1 000 | M1 + M4 | mois, trimestre | DIN sans vente : « non disponible » |
| KPI-M8-007 | Taux par patients-années | 001 / patients-années (jeu d'exposition M2-05) × 1 000 | M1 + M2 | période du jeu d'exposition | exposition absente : « non disponible » |
| KPI-M8-010 | Signaux ouverts / fermés | états courants et transitions | M2 events | mois | signaux non validés comptés à part |
| KPI-M8-011 | Mesures étrangères détectées / notifiées | nombre et délai | M2 events | mois | — |
| KPI-M8-012 | Communications sur les risques | diffusées | M2 events | mois | — |
| KPI-M8-020 | Plaintes qualité | reçues, closes, ouvertes en fin de période | M4 | mois | — |
| KPI-M8-021 | Rappels par classe | décidés par classe (I, II, III) | M4 | mois | — |
| KPI-M8-022 | Pénuries et cessations | confirmées, résolues, durée | M4 | mois | pénuries rejetées |
| KPI-M8-023 | Incidents RSD | pertes, vols, écarts d'inventaire | M4 | mois | — |
| KPI-M8-030 | Statut des autorisations | décompte par type et statut | M5 | à date | — |
| KPI-M8-031 | Écart jalon prévu / réel | réel − prévu (jours civils), médiane et max | M5 | à date | jalons non commencés |
| KPI-M8-032 | Respect des normes de service | autorisations décidées dans la norme / décidées | M5 | trimestre | arrêts d'horloge (M5) |
| KPI-M8-033 | Frais engagés | somme CAD | M5 | année | — |
| KPI-M8-034 | Marché : ventes, part générique, RAMQ | repris de M5/M4 | M4, M5 | mois | — |
| KPI-M8-040 | PNF en vigueur et revue | SOP effectives, revue due ≤ 30 j, en retard | M7 | à date | SOP retirées |
| KPI-M8-041 | Formation | assignations complétées / dues ; en retard | M7 | à date | comptes désactivés |
| KPI-M8-042 | Déviations et CAPA rattachées | par SOP | M7 | période | — |
| KPI-M8-043 | Veille bibliographique | exécutions réalisées / attendues selon la fréquence de la stratégie ; écart max entre deux exécutions | M3 | période | stratégies suspendues avec justification |
| KPI-M8-044 | Articles triés, cas créés | par stratégie | M3 | période | — |
| KPI-M8-045 | Mesures de PGR | engagements complétés, en retard | M2 | à date | — |
| KPI-M8-046 | Validation | tests exécutés, écarts, REQ couverts / REQ `confirmé` | M7 | version | REQ retirés |
| KPI-M8-050 | Respect des délais par règle | échéances `met` à temps / (`met` + `missed`) dont `dueAt` ∈ période, par `RULE_CODE` | M0 deadlines | mois | `waived`, `superseded` ; règles internes affichées à part |
| KPI-M8-051 | Délai médian jour 0 → réception officielle | médiane (`metAt` − `day0At`) des règles de transmission | M0 + M6 | mois | échéances ouvertes |
| KPI-M8-052 | Retards et causes | `missed` et `lateByMinutes`, cause saisie dans la justification M0 | M0 | mois | — |
| KPI-M8-053 | Taux de rejet des accusés | accusés négatifs / accusés reçus | M6 (+ M1 ACK E2B) | mois | essais en bac à sable |
| KPI-M8-054 | Documents en attente de signature | étapes de signature ouvertes, âge | M0 | à date | — |
| KPI-M8-055 | Préparation à l'inspection BPV | repris de M7-23 (GUI-0063) sans recalcul | M7 | à date | — |

## 10. Documents, gabarits et exports
- `TPL-M8-SNAPSHOT` : page de titre (numéro, période, `asOf`, audience, seuil de petits nombres), tableaux et graphiques, annexe des définitions (code, version, hachage), page de signatures. Formats DOCX et PDF/A-2b (QO-29).
- `TPL-M8-EXEC-MONTHLY` : synthèse de la conformité (E3), faits marquants par produit (E1), protocoles (E2), renvoi au rapport mensuel des homologations de M5 (`homologation.report.approved`) **sans le dupliquer** (QO-M8-03). Signatures : `authored` (`regulatory_affairs`), `reviewed` (`pv_head`, `qp_rsd` pour la section RSD), `approved` (`qa`).
- Exports CSV (RFC 4180, UTF-8), XLSX (une feuille par indicateur + feuille « Définitions »), PDF/A ; tous portent `asOf`, filtres, version des définitions et mention « petits nombres masqués » le cas échéant.

## 11. Intégrations externes
Aucune. M8 ne lit que les API internes. Diffusion du rapport mensuel par notification interne (le courriel reste désactivé tant que QO-52 n'est pas réglée).

## 12. Piste d'audit et validation
- Audités : création, gel, signature, remplacement des instantanés ; exports (requête, format, audience, hachage) ; approbation des définitions ; changement des paramètres (`ConfigChangeRequest`) ; diffusion.
- Validation : chaque définition a un test sur le jeu fixe `packages/db/seed/m8/fixture-kpi/**` (valeur attendue écrite dans la définition) ; test de reproductibilité (`asOf`) ; test de non-PII (canari : aucune colonne PII dans `m8_*`, aucun champ interdit dans les réponses) ; test du masquage des petits nombres (primaire et complémentaire) ; test de non-écriture (le compte de service M8 n'a aucune permission d'écriture sur les autres modules).

## 13. Tests d'acceptation (Gherkin, extraits ; fichiers `apps/api/tests/acceptance/m8/*.feature`)
```gherkin
@REQ-M8-002
Scénario: Une cellule sous le seuil est masquée dans un export externe
  Étant donné le seuil de petits nombres à 5
  Et 3 cas graves pour Bio-Méthadone (DIN de test) en janvier
  Quand j'exporte en CSV pour une audience externe
  Alors la cellule affiche "< 5"
  Et une cellule complémentaire de la même ligne est aussi masquée

@REQ-M8-003 @REQ-M8-004
Scénario: Chaque indicateur a une définition approuvée et un test sur le jeu fixe
  Étant donné le jeu de données fixe M8
  Quand je calcule KPI-M8-050 pour M1_HC_SERIOUS_DOMESTIC_ADR_15D en janvier
  Alors la valeur égale la valeur attendue écrite dans la définition
  Et l'infobulle affiche la formule, la source, la période et les exclusions

@REQ-M8-005
Scénario: Un instantané signé est immuable
  Étant donné un instantané figé et signé par la QA
  Quand quelqu'un tente de modifier ses valeurs
  Alors la modification est refusée et la tentative est auditée

@REQ-M8-006
Scénario: Le passage au détail respecte les droits du module source
  Étant donné un utilisateur executive_reader
  Quand il clique sur une tuile du tableau
  Alors aucun lien de détail n'est proposé

@REQ-M8-001
Scénario: Aucune donnée personnelle dans M8
  Quand le canari PII parcourt les tables m8_* et les réponses de /api/v1/m8
  Alors aucun champ PII n'est trouvé

@REQ-M8-009
Scénario: Rapport mensuel généré et approuvé
  Étant donné le 1er février
  Quand le rapport de janvier est généré, revu et approuvé
  Alors l'échéance M8_EXEC_MONTHLY_REPORT est marquée met et la version approuvée est visible par executive_reader
```

## 14. Lots de travail pour agents Claude Code

| ID | Titre | Description courte | Dépend de | Fichiers possédés | Est. (j-a) | Critères de fin | Parall. |
|---|---|---|---|---|---|---|---|
| M8-01 | Contrats M8 | DTO, permissions `stats.*`, événements `stats.*`, règle `M8_EXEC_MONTHLY_REPORT`, manifeste, abonnements | C0 ; décisions sur les demandes M8 | `packages/contracts/src/m8/**`, `…/events/m8.ts`, `…/deadlines/m8.ts` | 1 | Lint des registres vert | P |
| M8-02 | Schéma `m8_stats.prisma` | Tables §5, déclencheurs d'immuabilité, FK SQL | M8-01, M0-04 | `packages/db/schema/m8_stats.prisma`, migration M8-02 | 1,5 | Migration verte ; canari PII | S |
| M8-03 | Définitions et moteur pur | `compute()` + catalogue §9 + jeu fixe + valeurs attendues | M8-01 | `apps/api/src/m8-stats/metrics/**`, `packages/db/seed/m8/**` | 3 | Chaque KPI testé (couverture ≥ 80 %) | P |
| M8-04 | Projections par événements | Consommateurs idempotents §8 → `m8_fact_daily`, `m8_entity_state` ; reconstruction | M8-02, M0-05 (simulacres) | `apps/worker/src/m8/projections/**` | 2,5 | Rejeu complet = même état | P |
| M8-05 | Client des API d'agrégats | Lecture planifiée, `asOf`, journal `m8_aggregate_pull`, simulacres MSW | M8-01 ; demandes d'API acceptées | `apps/worker/src/m8/pull/**` | 2 | Tests sur simulacres | P |
| M8-06 | Petits nombres | Masquage primaire et complémentaire, paramètres | M8-03 | `apps/api/src/m8-stats/disclosure/**` | 1,5 | REQ-M8-002 vert | P |
| M8-07 | API de requêtes | Endpoints §7 (séries, tableaux, comparaison, drill-down) | M8-03, M8-04 | `apps/api/src/m8-stats/query/**` | 2 | OpenAPI ; 403/200 par rôle | S |
| M8-08 | Exports | CSV, XLSX, PDF/A via M0 export | M8-06, M8-07 | `apps/api/src/m8-stats/exports/**` | 1,5 | Fichiers validés ; audit | P |
| M8-09 | Instantanés signés | Gel, hachage, esign, remplacement | M8-07, M0 esign | `apps/api/src/m8-stats/snapshots/**`, `packages/documents/templates/m8/snapshot/**` | 1,5 | REQ-M8-005 vert | P |
| M8-10 | Rapport mensuel | Génération, échéance, signatures, diffusion | M8-09 | `apps/api/src/m8-stats/exec-report/**`, `apps/worker/src/m8/exec-report/**`, `packages/documents/templates/m8/exec-monthly/**` | 1,5 | REQ-M8-009 vert | P |
| M8-11 | Composants graphiques accessibles | Barres, courbes, Gantt + tableau équivalent, infobulle de définition | M0-10 | `packages/ui/src/charts/**` (demande à M0 : sous-dossier délégué) | 2 | axe-core sans violation | P |
| M8-12 | Écran E1 | Produits, teneurs, DIN | M8-07, M8-11 | `apps/web/app/[locale]/(stats)/stats/products/**` | 2 | Playwright FR/EN | P |
| M8-13 | Écrans E2 et E3 | Protocoles et conformité | M8-07, M8-11 | `…/(stats)/stats/{protocols,compliance}/**` | 2 | Playwright FR/EN | P |
| M8-14 | Écrans E4 et E5 | Instantanés, rapports, définitions | M8-09, M8-10 | `…/(stats)/stats/{snapshots,definitions}/**` | 1,5 | Playwright | P |
| M8-15 | Acceptation M8 | Suite Gherkin §13 + données synthétiques communes | tous | `apps/api/tests/acceptance/m8/**` | 1,5 | Tous les REQ-M8 couverts | S |

**Total M8 : 27 jours-agent, 15 lots.** Lots induits chez les autres modules (API d'agrégats, ≈ 0,5 j-a chacun, propriété du module source) : M0, M2, M3, M4, M5, M6, M7 → ≈ 3,5 j-a. **Jalon D8** : premier tableau de bord M8 sur données synthétiques = M8-03, M8-04, M8-07, M8-11, M8-12 (sur simulacres d'agrégats).

## 15. Questions ouvertes
| ID | Question | Destinataire | Valeur prudente appliquée (v0.2 : appliquée par flag) |
|---|---|---|---|
| QO-M8-01 | Valeur du seuil de petits nombres et périmètre (exports externes seulement, ou aussi la direction et les comités) | `privacy_officer`, `qa` | 5 ; appliqué aux exports externes et à `executive_reader` (flags `m8.small_cell.threshold`, `m8.small_cell.apply_to_executive`, `m8.small_cell.apply_to_internal = false`) |
| QO-M8-02 | Études post-commercialisation et études de bioéquivalence d'un façonnier : aucun module ne les enregistre. Créer un registre (lot M2 ou M5) ? | `pv_head`, `regulatory_affairs` | Section affichée « non disponible » ; aucune donnée inventée (flag `m8.post_market_studies.enabled = false`) |
| QO-M8-03 | Rapport mensuel à la direction : M5 a déjà `M5_MONTHLY_REPORT` (homologations). Un seul rapport consolidé (M8 inclut M5) ou deux rapports ? | Direction, `regulatory_affairs` | Deux rapports ; M8 renvoie à celui de M5 sans le dupliquer (flag `m8.exec_report.consolidate_m5 = false`) |
| QO-M8-04 | Taux par patients-années : quelle DDD et quelle source de ventes (ERP, 3PL) ? (rejoint QO-65) | `pv_head` | « Non disponible » tant que M2-05 n'a pas de jeu validé |
| QO-M8-05 | Quels comités reçoivent des instantanés signés et à quelle fréquence ? | `qa` | Sur demande ; aucun calendrier imposé |

## 16. Sources
M8 ne cite pas de nouvelle source : ses exigences héritées renvoient aux sources du §16 des modules M0, M2, M3 et M7 (consultées le 2026-11-28 par leurs auteurs). Documents internes : `docs/PROMPT_demarrage.md` §3 (demande de Biomed, 2026-11-28) ; `04_registres_transverses.md` §2, §3 et §5.

## 17. Écarts de la construction (v0.2, 2026-11-29)
- **Permissions d'agrégats** : une permission technique **par module source** (`core.aggregate.read`, `m1.aggregate.read` … `m7.aggregate.read`, comme DC-M2-03) au lieu de `stats.aggregate.read` (DC-M8-02, AM). Les codes de permission de M8 sont `m8.*` (motif des permissions `m<n>.*`).
- **Faits** : `m8_fact_daily.fact_kind` (type de fait : `m1.cases`, `m0.deadlines`, `ev.<événement>`) remplace `metric_code` (un fait alimente plusieurs indicateurs) ; `pull_id` relie un fait lu à sa lecture d'agrégats (reproductibilité). Les états (`m8_entity_state`) sont convertis en faits `state.<type>` pour le moteur.
- **Projections** : les consommateurs d'événements de M8 sont hébergés par le processus API (décision 2026-11-29b : « le processus API héberge les consommateurs des modules métier ») ; le code vit sous `apps/api/src/m8-stats/projections/**` au lieu de `apps/worker/src/m8/projections/**`. Le travailleur porte la lecture planifiée des agrégats (`apps/worker/src/m8/pull/**`) et la commande du rapport mensuel (`apps/worker/src/m8/exec-report/**`).
- **KPI-M8-042** : le rattachement des déviations et CAPA à une PNF n'existe pas dans M7 ; l'indicateur compte les déviations détectées et les CAPA mises en œuvre (exclusion écrite).
- **KPI-M8-052** : la cause saisie en texte libre n'est pas reprise (risque de renseignement personnel, REQ-M8-001).
- **KPI-M8-034** : part du segment générique « non disponible » (aucune source de marché).
- **KPI-M8-007** : taux calculé seulement pour un intervalle entièrement couvert par un jeu d'exposition validé, au prorata des jours (méthode affichée) ; sinon « non disponible ».
