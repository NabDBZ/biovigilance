# BioVigil

**Pharmacovigilance et affaires réglementaires de Biomed (génériques, Québec).**
Version courante : `1.0.0-rc.1` (version candidate, non validée).

> **English summary.** BioVigil is the pharmacovigilance (PV) and regulatory affairs platform of
> Biomed, a Québec generic-drug company. One web application covers individual case safety reports
> (ICSR, E2B(R3)), periodic reports and signals, literature monitoring, recalls, shortages and
> designated-substance (RSD) incidents, registration tracking, electronic submissions, and quality
> and compliance (validation, Law 25). Every regulated record goes through a hash-chained audit
> trail, deadlines are computed by a single engine, and electronic signatures require a fresh
> re-authentication. The interface is bilingual (French by default, English available). Test data
> is 100 % synthetic and **no real transmission to Health Canada is possible** until validation is
> complete. See [the English section](#english) below and the
> [User Guide](docs/guide/en/USER_GUIDE.md) (with screenshots).

## Aperçu

| Accueil : « Que dois-je faire maintenant ? »                  | Cas individuel (ICSR)                                       |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| ![Accueil de BioVigil](docs/guide/captures/fr/03-accueil.png) | ![Cas individuel](docs/guide/captures/fr/31-cas-detail.png) |

![Signature électronique d'un document](docs/guide/captures/fr/19-signature-reauth.png)

Toutes les captures du dépôt montrent des **données synthétiques** (comptes `Utilisateur fictif`,
produits `Bio-…`, DIN fictifs `9900000x`).

## Livrets et guides

| Document                                                                            | Langue   | Contenu                                                                                                                          |
| ----------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Guide utilisateur](docs/guide/fr/GUIDE_UTILISATEUR.md)                             | Français | Livret pas à pas avec captures : connexion, menus, tâches, documents, signature, modules M1 à M8, administration, glossaire, FAQ |
| [User Guide](docs/guide/en/USER_GUIDE.md)                                           | English  | Same content, with English screenshots                                                                                           |
| [Démarrage local](docs/DEMARRAGE_LOCAL.md)                                          | Français | Lancer toute la pile en local, comptes de test, parcours par module                                                              |
| [Règles du dépôt](CLAUDE.md)                                                        | Français | Règles non négociables (audit, signatures, PII, échéances, i18n)                                                                 |
| [Spécifications](docs/specs/00_LISEZMOI.md)                                         | Français | Architecture, modèle de données, registres, une spécification par module                                                         |
| [Direction visuelle](docs/design/DIRECTION_VISUELLE.md)                             | Français | « L'Officine lumineuse » : jetons, composants, ergonomie                                                                         |
| [Validation et pièces manquantes](docs/validation/integration/PIECES_MANQUANTES.md) | Français | Ce qu'il reste à faire avant la mise en production                                                                               |

## Fonctionnement général

### Rôles

Chaque personne se connecte avec son compte d'entreprise (Microsoft Entra ID visé ; un émetteur de
développement le remplace en local). Les **11 rôles** déterminent ce qui est visible et permis :
administrateur système (`admin_system`), responsable PV (`pv_head`), spécialiste PV
(`pv_specialist`), évaluateur médical (`medical_reviewer`), personne qualifiée RSD (`qp_rsd`),
assurance qualité (`qa`), affaires réglementaires (`regulatory_affairs`), inspecteur en lecture
seule (`read_only_auditor`), responsable de la protection des renseignements personnels
(`privacy_officer`), lecture de direction (`executive_reader`) et le rôle de base `employee`. La
matrice complète est au registre `docs/specs/04_registres_transverses.md` §5. Le contrôle d'accès
réel est toujours fait par l'API ; l'interface ne fait que masquer ce qui n'est pas permis.

### Navigation

- **En-tête** : recherche globale (`Ctrl+K`), bascule FR/EN, menu utilisateur.
- **Barre latérale**, en trois groupes : _Mon travail_ (accueil, tâches, échéances, documents,
  recherche, listes de référence, confidentialité), _Dossiers réglementaires_ (un module par
  entrée, M1 à M8) et _Contrôle et administration_ (piste d'audit, espace inspecteur, paramètres,
  gabarits, conservation, système, utilisateurs).
- **Accueil** : « Que dois-je faire maintenant ? » : en retard, aujourd'hui, cette semaine, puis
  les échéances et les signatures à faire.
- Une entrée n'apparaît que si le rôle de la personne y donne accès.

### Cycle typique d'un dossier

```mermaid
flowchart LR
  A[Réception<br/>jour 0] --> B[Évaluation<br/>saisie, codage MedDRA,<br/>triage, causalité]
  B --> C[Échéance<br/>calculée par le moteur<br/>à partir du jour 0]
  C --> D[Document<br/>rédaction, revue,<br/>PDF/A]
  D --> E[Signature électronique<br/>réauthentification + MFA]
  E --> F[Soumission<br/>M6 : paquet, bac à sable,<br/>accusés]
```

1. **Réception** : un employé déclare l'effet indésirable (formulaire interne) ou le cas arrive par
   un autre canal. La date et l'heure de connaissance fixent le **jour 0**.
2. **Évaluation** : saisie, codage MedDRA (fictif en développement), triage, causalité, récit,
   revue médicale.
3. **Échéance** : le moteur `@biovigil/deadlines` crée les échéances (heures, jours civils, jours
   ouvrables, mois) ; elles apparaissent à l'accueil, dans « Mes tâches » et dans « Échéances ».
4. **Document** : rédaction dans l'éditeur, soumission en revue, versions immuables.
5. **Signature électronique** : défi + jeton d'identité frais (réauthentification avec MFA), lien
   indissociable avec la version signée, rendu PDF/A conservé en WORM.
6. **Soumission** : M6 assemble un paquet validé, le transmet (bac à sable vers un simulateur en
   développement), rapproche les accusés de réception et marque l'échéance respectée.

## Modules M0 à M8

| Module                        | Rôle                                                                                                                                        | Écrans principaux                                                                                                                            | Permission d'entrée (lecture) |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **M0** Socle                  | Identité, rôles, audit, signatures, documents, échéances, notifications, recherche, référentiels, conservation, inspection, confidentialité | Accueil, Mes tâches, Échéances, Documents, Recherche, Listes de référence, Confidentialité, Piste d'audit, Espace inspecteur, Administration | `core.*` (selon l'écran)      |
| **M1** Cas individuels (ICSR) | Réception, validité, codage MedDRA, triage, causalité, revue, E2B(R3), échéances de déclaration                                             | `/pv/cases`, Réception, Accusés, Doublons, Concédants, Exports, Tableau de bord, Mode dégradé                                                | `m1.case.read`                |
| **M2** Rapports et signaux    | Rapports de synthèse annuels (RSA), RSSP, signaux, plan de gestion des risques, mesures étrangères                                          | `/m2`, Veille étrangère, Paquet d'inspection                                                                                                 | `m2.dashboard.read`           |
| **M3** Veille bibliographique | Stratégies de recherche par molécule, exécutions, tri en deux niveaux, cas issus de la littérature, synthèse de période                     | `/m3`, Stratégies, Exécutions, Tri de niveau 1, Cas créés, Synthèse                                                                          | `m3.source.read`              |
| **M4** Rappels, pénuries, RSD | Plaintes qualité, évaluation des risques sanitaires, rappels, pénuries, incidents de substances désignées, destructions, rapport mensuel    | `/m4`, Plaintes, Pénuries, RSD, Registres RSD, Prévision, Paramètres                                                                         | `m4.dashboard.read`           |
| **M5** Homologations          | Autorisations, DIN, jalons, normes de service, concédants, veille réglementaire et concurrentielle, rapport mensuel                         | `/registration`, Ligne du temps, Concédants, Alertes, Veille réglementaire, Registre des recherches                                          | `m5.dashboard.read`           |
| **M6** Soumissions            | Paquets, canaux (AS2/CESG, courriel, portail, télécopieur), file d'envoi, accusés, rapprochement, pannes                                    | `/submissions`, File, Dossiers, Journal, Pannes et repli, Rapprochement                                                                      | `m6.dashboard.read`           |
| **M7** Qualité et conformité  | Validation, changements, déviations, CAPA, PNF et formation, inspections, Loi 25 (EFVP, incidents), continuité                              | `/quality` et ses 12 sections                                                                                                                | `m7.validation.read`          |
| **M8** Statistiques           | Tableaux de bord consolidés en lecture seule, instantanés signés, définitions des indicateurs                                               | `/stats`, Produits, Protocoles, Conformité, Instantanés, Définitions                                                                         | `m8.dashboard.read`           |

Le détail de l'accès par rôle est dans le [guide utilisateur](docs/guide/fr/GUIDE_UTILISATEUR.md).

### Assistant de rédaction IA du RSA

L'assistant propose un **brouillon** de sections du rapport de synthèse annuel (format Santé Canada)
à partir des seules sources cochées par la personne (monographie, résumés d'articles retenus par M3,
avis de Santé Canada, chiffres de la compilation). Garde-fous : désactivé par défaut (indicateur
`m2.ai.asr_drafting.enabled`, propriétaire AQ, interrupteur d'arrêt) ; liste blanche des données
envoyées, aucune donnée de patient ni cas individuel ; aucun chiffre hors de l'instantané ; chaque
phrase cite un extrait **mot pour mot**, ouvrable dans une visionneuse avec contrôle d'intégrité ;
tout arrive en **suggestions** ; relecture puis QA par **deux personnes** avant la mise en revue ;
l'IA ne signe jamais et chaque signature porte la mention « Rédaction assistée par IA » ; audit sans
texte ; modèle **auto-hébergé**, à qualifier avant toute activation. Références :
[spécification IA-01](docs/specs/ia/IA-01_redaction_assistee_RSA.md),
[déploiement du modèle](docs/runbooks/ia-deploiement-modele.md),
[guide, §6.5](docs/guide/fr/GUIDE_UTILISATEUR.md#65-assistant-de-rédaction-ia-du-rapport-annuel-rsa),
[dossier de validation](docs/validation/ia/README.md).

## Architecture

```mermaid
flowchart TB
  U[Navigateur<br/>FR / EN] --> W[apps/web<br/>Next.js 15, React 19]
  W -->|REST JSON /api/v1| A[apps/api<br/>NestJS + Fastify<br/>modules M0 à M8]
  A --> PG[(PostgreSQL 16<br/>Prisma, PII chiffrées)]
  A --> R[(Redis<br/>sessions, files BullMQ)]
  A --> OB[Outbox transactionnelle<br/>bus d'événements]
  A --> AU[Piste d'audit<br/>chaînée par hachage]
  A --> WO[Stockage WORM<br/>versions signées, PDF/A]
  WK[apps/worker<br/>BullMQ] --> R
  WK --> PG
  OB --> WK
  A -.OIDC.-> ID[Entra ID<br/>émetteur de dev en local]
  A -.bac à sable.-> SIM[Simulateurs M6<br/>CESG, Canada Vigilance]
  P[packages/*<br/>contracts, db, audit, esign, deadlines,<br/>documents, events, e2b, gateway, i18n, ui...] --- A
  P --- W
  P --- WK
```

- **`apps/api`** : API REST NestJS ; un dossier par module (`m0-core`, `m1-icsr`, …) ; schémas Zod
  partagés et OpenAPI généré (`packages/contracts`).
- **`apps/worker`** : tâches BullMQ (rappels et escalades d'échéances, notifications, ancrage horaire
  et vérification quotidienne de la piste d'audit, ingestions planifiées, M6 et M8).
- **`apps/web`** : interface Next.js, toutes les routes sous `app/[locale]/`, libellés par clés i18n
  (`packages/i18n`), composants partagés (`packages/ui`).
- **`packages/`** : `contracts`, `db` (Prisma, migrations, jeu synthétique), `audit`, `esign`,
  `deadlines` (moteur d'échéances pur), `documents`, `events` (bus à outbox), `identity`, `security`
  (chiffrement des PII, masquage), `tasks`, `search`, `notifications`, `e2b` (génération et
  validation E2B(R3)), `gateway` (transmissions), `i18n`, `ui`, `testing`.
- **Piste d'audit chaînée** : chaque événement contient le hachage du précédent ; ancrage horaire et
  vérification quotidienne par le travailleur.
- **Outbox** : les événements inter-modules sont écrits dans la même transaction que la donnée
  métier, puis publiés (`préfixe.entité.verbe_passé`).
- **WORM** : les versions signées et leur PDF/A sont stockées dans un stockage à écriture unique
  (simulé en local, MinIO ou Azure Blob immuable visé).
- **Chiffrement des PII** : chiffrement en enveloppe au repos, masquage par défaut à l'écran,
  exclusion des journaux ; `TransferGuard` bloque tout export de PII sans autorisation de transfert.

## Démarrage local

Prérequis : Node.js 22, pnpm 10.28, PostgreSQL 16, Redis, LibreOffice (pas de Docker).

```bash
bash tools/dev/services.sh   # PostgreSQL et Redis locaux (si nécessaire)
pnpm install
pnpm dev:all                 # base, jeu synthétique, OIDC de dev, API :4000, travailleur, web :3000
```

Ouvrir <http://localhost:3000/fr>, puis « Se connecter » et choisir un compte synthétique chez
l'émetteur de développement (aucun mot de passe). Comptes de test : `pv_specialist`, `qa`,
`pv_head`, `regulatory_affairs`, `qp_rsd`, `medical_reviewer`, `privacy_officer`,
`read_only_auditor`, `executive_reader`, `admin_system`. Les parcours par module sont dans
[`docs/DEMARRAGE_LOCAL.md`](docs/DEMARRAGE_LOCAL.md).

Les captures du guide sont régénérées par `node tools/dev/demo/guide-captures.cjs` quand la pile
tourne.

## Conformité

- **Loi 25 (Québec) et LPRPDE** : PII chiffrées, masquées par défaut, hors des journaux ;
  résidence des données visée en Azure Canada Est ; toute communication hors Québec exige une EFVP
  et une entente écrite (`TransferGuard`).
- **Données synthétiques** : aucune donnée de patient réelle dans le dépôt, les tests ou les captures.
- **Aucune transmission réelle à Santé Canada** : les canaux sont des simulateurs ; le mode direct
  est interdit sans inscription de production, démarches externes et validation (M6, M7).
- **Accessibilité WCAG AA** : tests axe-core sans violation en FR et en EN.
- **Bilinguisme** : interface FR (défaut) et EN, aucun texte en dur ; documents réglementaires dans la
  langue choisie.
- **Traçabilité** : chaque exigence porte un identifiant `REQ-M<n>-NNN` ; chaque test d'acceptation en
  cite au moins un ; la matrice est générée (`docs/validation/integration/matrice-consolidee.md`).
- **Piste d'audit et signatures** : toute écriture réglementée est auditée ; les signatures passent
  par `@biovigil/esign` (réauthentification avec MFA).

## État du projet

- Version **`1.0.0-rc.1`** (2026-12-01) : toute l'application tourne par `pnpm dev:all`.
  320 exigences confirmées sur 320 sont couvertes par au moins un test exécutable (348 au périmètre,
  28 « à confirmer »), 0 dérogation (voir [`CHANGELOG.md`](CHANGELOG.md)).
- **La barrière de mise en production est fermée** (`release.go_live_allowed` = faux) : IQ en
  environnement de validation, PQ, dossier de validation, rapport de validation et EFVP sont des
  brouillons ou restent à faire par Biomed. Les 23 prérequis externes (CESG, MedDRA, Entra ID,
  EFVP, stockage objet, veraPDF, etc.) et les pièces de gouvernance sont listés dans
  [`docs/validation/integration/PIECES_MANQUANTES.md`](docs/validation/integration/PIECES_MANQUANTES.md).
- Limites connues du développement : [`docs/DEMARRAGE_LOCAL.md`](docs/DEMARRAGE_LOCAL.md) §8.

---

## English

### What it is

BioVigil is Biomed's pharmacovigilance and regulatory affairs platform (Québec, generic drugs). It
covers nine modules:

| Module                          | Purpose                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **M0** Core                     | Identity, roles, audit trail, e-signatures, documents and editor, deadlines, notifications, search, reference lists, retention, inspector workspace, privacy |
| **M1** Individual cases (ICSR)  | Intake, validity, MedDRA coding, triage, causality, review, E2B(R3) generation, reporting deadlines                                                          |
| **M2** Reports and signals      | Annual summary reports (ASR), issue-related summaries, signals, risk management plans, foreign actions                                                       |
| **M3** Literature monitoring    | Search strategies per molecule, runs, two-level screening, cases from literature                                                                             |
| **M4** Recalls, shortages, CDSR | Quality complaints, health hazard assessments, recalls, shortages, designated-substance incidents, monthly report                                            |
| **M5** Registrations            | Authorizations, DINs, milestones, licensors, regulatory and competitive watch                                                                                |
| **M6** Submissions              | Packages, channels, send queue, acknowledgements, reconciliation, outages                                                                                    |
| **M7** Quality and compliance   | Validation, changes, deviations, CAPA, SOPs and training, inspections, Law 25, continuity                                                                    |
| **M8** Statistics               | Read-only consolidated dashboards and signed snapshots                                                                                                       |

Typical flow: **intake** (day 0) → **assessment** → **deadline** (computed by one engine) →
**document** → **electronic signature** (fresh re-authentication with MFA) → **submission**
(sandbox only in development). Roles drive what each person sees (11 roles); the API enforces access.

**AI drafting assistant (ASR).** Proposes a draft of annual summary report sections from the sources
the user ticks only. Guardrails: off by default (QA-owned flag, kill switch), whitelisted inputs with
no patient data, no figure outside the compilation snapshot, word-for-word cited excerpts opened in
a viewer with integrity check, suggestions only, review then QA by two people before review, the AI
never signs and every signature carries an "AI-assisted drafting" statement, text-free audit,
self-hosted model to be qualified before activation. See
[IA-01](docs/specs/ia/IA-01_redaction_assistee_RSA.md) (French),
[model deployment runbook](docs/runbooks/ia-deploiement-modele.md),
[user guide §6.5](docs/guide/en/USER_GUIDE.md#65-ai-drafting-assistant-for-the-annual-summary-report-asr).

### Architecture

NestJS API (`apps/api`), BullMQ worker (`apps/worker`), Next.js web app (`apps/web`, FR/EN), shared
packages (`packages/*`), PostgreSQL 16 with Prisma, Redis, a hash-chained audit trail, a
transactional outbox for events, WORM storage for signed versions, and envelope encryption of PII.
See the diagram above.

### Run it locally

```bash
bash tools/dev/services.sh && pnpm install && pnpm dev:all
```

Open <http://localhost:3000/en>, click _Sign in_ and pick a synthetic account (for example
`pv_specialist`, `qa`, `pv_head`). Details: [`docs/DEMARRAGE_LOCAL.md`](docs/DEMARRAGE_LOCAL.md)
(in French).

### Compliance and status

Law 25 and PIPEDA oriented (encrypted, masked PII; Canadian data residency targeted), synthetic data
only, **no real transmission to Health Canada**, WCAG AA, bilingual UI, REQ-level traceability.
Version `1.0.0-rc.1` is a release candidate, **not validated**; the go-live gate is closed. Missing
items: [`PIECES_MANQUANTES.md`](docs/validation/integration/PIECES_MANQUANTES.md).
Step-by-step user guide: [`docs/guide/en/USER_GUIDE.md`](docs/guide/en/USER_GUIDE.md).
