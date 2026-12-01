# 01 — Architecture de BioVigil

> Version 0.2 — 28 novembre 2026 (intégration des demandes de contrat : `04_registres_transverses.md` §1). Toute modification passe par une demande de contrat (`CLAUDE.md` §6).

## 1. But
Une seule plateforme web pour : (1) les déclarations d'effets indésirables (cas individuels, ICSR) ; (2) les rapports périodiques et la détection de signaux ; (3) la veille bibliographique ; (4) les rappels, pénuries, plaintes qualité et incidents de substances désignées (pertes, vols) ; (5) le suivi de nos homologations de génériques et la veille réglementaire ; (6) la préparation, la signature, l'export et la transmission électronique des documents à Santé Canada ; (7) la qualité et la validation du système lui-même. Toute la documentation antérieure y est consultable, et les documents sont modifiables dans la plateforme avant export ou soumission.

## 2. Pile technique (décision ; à ne changer que par demande de contrat)
| Couche | Choix | Raison |
|---|---|---|
| Monodépôt | pnpm + Turborepo | Plusieurs agents en parallèle, frontières de paquets nettes |
| Interface | Next.js (App Router) + React + TypeScript + Tailwind + shadcn/ui | Écosystème mature, rendu serveur, i18n (`next-intl`) |
| API | NestJS (un module Nest par module BioVigil) | Modules isolés, injection de dépendances, garde d'accès par rôle |
| Base de données | PostgreSQL 16 + Prisma (schéma multifichier `prismaSchemaFolder`) | Transactions, recherche plein texte français, JSONB, `pgcrypto` |
| Files d'attente et tâches planifiées | BullMQ + Redis | Calcul des échéances, ingestions planifiées (BDPP, rappels, littérature), envois |
| Stockage des fichiers | Stockage objet versionné, avec verrou d'objet (WORM) pour les versions signées, **dans la région retenue au §8** (adaptateur `ObjectStore` : compatible S3 ou stockage Blob immuable) | Intégrité et conservation |
| Éditeur de documents | TipTap (ProseMirror) avec gabarits, champs fusionnés, suivi des modifications et commentaires ; collaboration Hocuspocus auto-hébergée (TipTap Cloud exclu) | Modifier dans la plateforme avant export |
| Export | DOCX (bibliothèque `docx`), PDF/A via Gotenberg (LibreOffice/Chromium), XML E2B(R3) et R2 via `packages/e2b` + validation XSD | Formats exigés par Santé Canada |
| Recherche | PostgreSQL FTS (configuration `french` et `english`) ; option `pgvector` pour la recherche sémantique dans l'historique documentaire | Consulter la documentation antérieure |
| Authentification | OIDC (Microsoft Entra ID de Biomed), MFA obligatoire ; réauthentification OIDC (`prompt=login` + MFA) pour chaque signature ; comptes de service pour les intégrations | SSO d'entreprise |
| Transport AS2 (M6) | Composant AS2 libre, auto-hébergé dans la région du §8, derrière l'interface `As2Transport` (OpenAS2 candidat, choix final au lot M6-13 ; DC-M6-03) | CESG (FDA ESG) et Canada Vigilance |
| Observabilité | OpenTelemetry, journaux structurés sans PII | Inspection et support |
| Hébergement | **Région principale : Azure Canada Est (Québec)** si les services requis y sont offerts ; sinon EFVP + entente écrite avant la mise en production (voir §8) ; sauvegardes chiffrées au Québec ou, à défaut, au Canada sous EFVP | Loi 25 (art. 17), résidence des données |

## 3. Structure du dépôt
```
biovigil/
  apps/
    web/                 # Next.js : interface FR/EN ; toutes les routes sous app/[locale]/
    api/                 # NestJS : un dossier par module (m0-core, m1-icsr, m2-safety, m3-literature, m4-recalls, m5-regwatch, m6-submissions, m7-quality)
    worker/              # BullMQ : tâches planifiées, ingestions, transmissions (src/m0-core, src/m1 … src/m7)
  packages/
    contracts/           # Schémas Zod, types, événements, règles d'échéance, OpenAPI (propriété : M0 ; sous-dossiers proposés par chaque module)
    db/                  # Prisma : schema/core.prisma (M0) + schema/m<n>*.prisma ou schema/m<n>/ (chaque module)
    audit/               # Piste d'audit (M0)
    esign/               # Signatures électroniques (M0)
    documents/           # Gestion documentaire, gabarits, éditeur, export, import (M0) ; gabarits des modules sous templates/m<n>/
    deadlines/           # Moteur d'échéances réglementaires (M0) : aucune règle de module n'y est codée
    events/              # Bus d'événements interne, outbox (M0)
    identity/            # OIDC, sessions, RBAC, politiques ABAC (M0)
    security/            # Chiffrement des PII, masquage, index aveugles, effacement cryptographique (M0)
    tasks/, search/, notifications/, i18n/   # Services transverses (M0)
    testing/             # Simulacres en mémoire, suite de tests de contrat, gestionnaires MSW (M0)
    e2b/                 # Générateur, analyseur et validateur ICH E2B(R3)/(R2), ACK, CIOMS (M1)
    gateway/             # Transmission CESG/REP, CVP, courriel, portails, accusés (M6)
    ui/                  # Composants partagés (M0)
    config/, config-eslint/
  tools/                 # traceability (M7), contracts (M0), m6-simulator (M6), iq (M7), perf
  infra/                 # Infrastructure-as-code (région du §8), sauvegardes, AS2
  docs/
    specs/               # Ce guide
    contract-requests/
    validation/          # Matrice de traçabilité, plans de validation (M7)
```
**Conventions de chemins** (correction d'intégration, `04_registres_transverses.md` §6) :
- Contrats : `packages/contracts/src/<m>/…` (DTO), `packages/contracts/src/events/<m>.ts` ou `…/events/<m>/**`, `packages/contracts/src/deadlines/<m>.ts`. Un chemin écrit sans `src/` dans une spec de module se lit sous `src/`.
- Prisma : un module peut avoir plusieurs fichiers s'ils portent son préfixe (`m4/`, `m7_quality.prisma`, `m1-icsr.prisma`…) (DC-M7-03). Les références aux entités communes sont des colonnes `…_id` + **clé étrangère SQL** dans la migration du module, sans relation Prisma vers `core.prisma` (décision M4-00).
- Web : `apps/web/app/[locale]/<groupe du module>/…`. Les chemins `apps/web/app/(core)/…` de M0 se lisent `apps/web/app/[locale]/(core)/…`.

## 4. Modules et propriétaires
La répartition entre agents est donnée par `03_plan_agents.md` (couloirs pour 4, 6 ou 8 agents) ; la colonne « Agent » ci-dessous est la répartition de rédaction.

| Module | Nom | Agent (rédaction) | Préfixes d'événements | Dépend de |
|---|---|---|---|---|
| M0 | Socle : identité, rôles, audit, signatures, documents et éditeur, échéances, notifications, recherche, référentiels | Agent A | `core` | — |
| M1 | Cas individuels d'effets indésirables (ICSR) et E2B(R3) | Agent B | `icsr` | M0 (+ M3, M4 et M5 par événements ; M6 par API) |
| M2 | Rapports périodiques (RSA, RSSP), signaux, gestion des risques, mesures étrangères | Agent C | `safety` | M0, M1, M3 (+ M5, M6) |
| M3 | Veille bibliographique | Agent C | `literature` | M0, M1 |
| M4 | Rappels, pénuries, plaintes qualité, incidents de substances désignées (RSD) | Agent D | `supply` | M0 (+ M1, M5, M6) |
| M5 | Veille réglementaire et suivi des homologations (DIN, licences, concurrents) | Agent E | `homologation`, `regwatch` | M0 (+ M6) |
| M6 | Soumissions et échanges électroniques avec Santé Canada | Agent F | `submission` | M0 ; appelé par M1, M2, M4, M5, M7 ; barrière M7 |
| M7 | Qualité, validation du système informatisé et conformité (BPV, Loi 25) | Agent F | `validation`, `quality`, `training`, `inspection`, `privacy`, `continuity` | Tous (lecture) |

## 5. Services transverses fournis par M0 (contrats obligatoires)
- `audit.record(ctx, {action, entity, before, after, reason, approvedBy?})` : dans la transaction de l'écriture métier ; immuable, chaîné par hachage (chaque événement contient le hachage du précédent).
- **Signature électronique** (décision DC-M0-ESIGN, remplace `esign.sign({documentVersionId, meaning, password|mfa})`) : `esign.createChallenge({target, meaning})` puis `esign.sign({challengeId, idToken})`. La preuve d'identité est un **jeton OIDC frais** (réauthentification Entra ID avec MFA, `auth_time` ≤ 120 s) ; BioVigil ne détient aucun mot de passe. Les endpoints des modules reçoivent `esign: EsignProof = {challengeId, idToken}`. Significations : `authored`, `reviewed`, `approved`, `submitted`, `acknowledged` (attestation de formation, DC-M7-02), `witnessed` (témoin d'une destruction RSD). Cible : une version de document ou un instantané d'entité canonique calculé côté serveur.
- `documents` : dépôt versionné, gabarits, éditeur collaboratif, verrouillage à la signature, export DOCX/PDF-A, rendu des champs fusionnés depuis les entités.
- `deadlines.schedule({rule, entity, day0, day0At?, dueAt?})` : règles nommées déclarées par chaque module dans `packages/contracts/src/deadlines/<m>.ts` (ex. `M1_HC_SERIOUS_DOMESTIC_ADR_15D`). Formes de calcul (DC-M2-02, M4-00) : `hours` (à la minute depuis `day0At`), `calendar_days` (fin de journée HE, le jour 0 ne compte pas), `business_days` (**comptés en jours civils tant que le flag de la règle n'est pas activé**, valeur prudente), `months`, `offset_before` (« au moins N avant » une date cible), `anchor`, `explicit` (échéance fixée par l'autorité). Rappels par défaut J-5, J-2, J0 ; rappels en heures ou en fraction du délai ; listes d'astreinte ; escalade. Registre unique : `04_registres_transverses.md` §2.
- `tasks` : tâches assignées, files par rôle, double vérification, tableau de bord des retards.
- `search` : index unifié (documents, cas, rapports, rappels, homologations) ; `searchRecords.create(...)` : trace de toute recherche réglementaire (`SearchRecord`, DC-M3-03).
- `notifications` : courriel + notifications internes ; jamais de PII dans les courriels.
- `events` : bus avec outbox transactionnelle ; nom `préfixe.entité.verbe_passé`, un préfixe appartient à un seul module (§4) ; registre : `04_registres_transverses.md` §3.
- `TransferGuard` + `DataTransferAuthorization` : blocage de toute communication de PII hors Québec sans EFVP et entente écrite valides (Loi 25, art. 17).

**Règles d'échange entre modules** (décisions d'intégration, `04_registres_transverses.md` §1) :
- **INT-02 — Soumissions** : un module amont demande une transmission par l'appel synchrone `POST /api/v1/m6/submissions` (compte de service, idempotent sur `sourceModule` + `sourceRef`, avec `deadlineId`). Les événements `*.submission_requested` ne servent qu'à la traçabilité ; M6 ne crée jamais de `Submission` depuis un événement.
- **INT-03 — Preuve de respect d'une échéance de transmission** : le module propriétaire de l'échéance appelle `deadlines.markMet` à la réception de `submission.receipt.confirmed` (ou `submission.e2b.ack_received` positif). `metAt` = réception officielle par Santé Canada (`hcOfficialReceiptAt` ; pour le CESG, la plus tardive de l'*ACK Receipt* et du début du jour ouvrable réputé). Pour un canal sans accusé (courriel, portail, télécopie), `metAt` = horodatage prouvé de l'envoi. M0 ne marque jamais l'échéance d'un autre module.
- **INT-04 — Une seule signature `submitted` par `Submission`** : apposée dans M6 sur le manifeste du paquet, sauf pour E2B où la signature `submitted` du `pv_head` dans M1 vaut pour la `Submission`.
- **Données agrégées** : M2 lit les cas de M1 par `GET /api/v1/m1/aggregate/cases` (sans PII, `asOf` reproductible) ; M3 crée les cas de littérature par `POST /api/v1/m1/cases/from-literature` (idempotent sur `m3OutcomeId`).

## 6. Rôles (RBAC) de base
`admin_system`, `pv_head` (responsable de la pharmacovigilance), `pv_specialist`, `qp_rsd` (responsable qualifié RSD et suppléants), `qa` (assurance qualité), `regulatory_affairs`, `medical_reviewer`, `read_only_auditor` (inspecteur, lecture seule et journal d'audit), plus, par décision d'intégration :
- `employee` : rôle de base de tout compte humain actif (formulaire interne d'EI, signalement d'un incident de confidentialité, demande de changement, formation personnelle) ;
- `privacy_officer` : responsable de la protection des renseignements personnels ou son délégué (Loi 25 ; DC-M7-01) ;
- `executive_reader` : direction (PDG) ; lecture des tableaux de bord agrégés sans PII et des rapports approuvés ; aucune écriture ni signature (CR-M5-03).

Les désignations réglementaires (`rp`, `qp`, `aqp`, `pv_head`, `pv_head_alternate`, `qa_head`, `privacy_officer`, `qhp` = PSQ) sont portées par `PersonRegulatoryRole`, pas par le RBAC ; les politiques ABAC les exigent pour certaines signatures. Chaque module précise sa matrice rôle × action ; la matrice globale est au `04_registres_transverses.md` §5.

## 7. Exigences non fonctionnelles
- Disponibilité ≥ 99,5 % en heures ouvrables ; procédure de continuité si la plateforme est indisponible pendant un délai réglementaire (24 h, 72 h, 15 jours) : trousse hors ligne et formulaires papier documentés par M7 (§3.6 de M7).
- Sauvegardes quotidiennes chiffrées, restauration testée chaque trimestre (règle `M7_RESTORE_TEST`, 90 j).
- Conservation des dossiers : classes de conservation de M0 (`RetentionClass`), durée par type d'enregistrement ; valeurs par défaut prudentes indiquées par chaque module (PV 25 ans ; RSD ≥ 2 ans ; registre Loi 25 ≥ 5 ans ; BPF 1 an après la DLU) ; aucune destruction d'un document non classé.
- Accessibilité : WCAG 2.1 AA.
- Performance : recherche < 2 s sur 10 ans de données.

## 8. Hébergement, résidence des données et Loi 25 (décision d'intégration du 2026-11-28)
**Constat** (M0 REQ-M0-058, M6 §11, M7 §11) : la région « Azure Canada Central » citée auparavant est à **Toronto**, hors du Québec. L'art. 17 de la *Loi sur la protection des renseignements personnels dans le secteur privé* vise la communication de renseignements personnels hors du Québec **et** le fait de confier à l'extérieur du Québec leur conservation ou leur traitement : une EFVP puis une entente écrite sont exigées avant. BioVigil contient des PII de patients et de déclarants (M1), de plaignants (M4) et de contacts (M5, M6).

**Décisions** :
1. **Région principale : Azure Canada Est (ville de Québec)**, si les services requis y sont offerts au moment du lot d'infrastructure (à vérifier par la TI de Biomed et consigner dans l'inventaire M0 `/system/info` et l'IQ M7-11) : PostgreSQL 16 géré (PITR), Redis géré, hébergement de conteneurs, stockage objet immuable (WORM), coffre de clés HSM, sauvegardes, journalisation. Une plateforme hébergée au Québec chez un autre fournisseur est acceptable aux mêmes conditions.
2. **Si un service requis n'est pas offert au Québec**, ou si une copie quitte le Québec (région de repli, réplication géographique ou sauvegarde dans la région jumelée, journaux ou support du fournisseur), ce traitement hors Québec n'est permis qu'après **une EFVP et une entente écrite** couvrant ce service, approuvées par le responsable de la protection des renseignements personnels, **avant la mise en production** (barrière `M7_EFVP_BEFORE_GO_LIVE`). En attendant, l'environnement de production ne reçoit aucune PII réelle.
3. **Échanges avec Rusan Pharma (Inde)** au titre de la SDEA (cas, réconciliations, signaux, plaintes) : communication hors Québec. EFVP + entente écrite (avenant à la SDEA si nécessaire) ; tant qu'aucune `DataTransferAuthorization` valide n'existe, `TransferGuard` bloque tout paquet contenant des PII vers Rusan (M0 REQ-M0-058, M1 échanges partenaires).
4. **Transit par la passerelle de la FDA (États-Unis)** : toute transaction CESG passe par l'ESG de la FDA. EFVP qui constate le contenu (renseignements surtout professionnels ; aucune PII de patient dans un RSA, un avis ou un PGR, vérifié par un contrôle anti-PII avant l'envoi). Les ICSR passent par le canal Canada Vigilance (`CVP_AS2`) et non par le CESG, sous réserve de la confirmation du TPMO ; si Santé Canada impose le CESG pour les ICSR, EFVP et entente avant d'activer ce canal.
5. **Services Microsoft (Entra ID, Exchange Online / Graph, Teams)**, fournisseur de télécopie, CRO ou fournisseur de veille éventuels : région des données et entente vérifiées ; EFVP si une donnée sort du Québec. Le courriel sortant reste sans PII ; tant que la résidence d'Exchange Online n'est pas confirmée, `notifications.email_enabled = false` (M0 Q-06).
6. Ces EFVP sont des **prérequis externes bloquants** de la mise en production (`03_plan_agents.md` §9, P-07 à P-09) et sont produites par M7 (M7-24, M7-33).
