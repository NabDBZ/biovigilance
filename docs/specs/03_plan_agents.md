# 03 — Plan de construction par agents Claude Code en parallèle

> Version 0.1 — 28 novembre 2026. S'appuie sur le §14 (lots) de chaque spec, sur `04_registres_transverses.md` et sur une simulation d'ordonnancement du graphe des 267 lots (méthode au §10). Les durées sont des **jours ouvrés** depuis J0 (début du lot M0-01).

## 1. Principes
1. **Contrats d'abord** : rien d'autre que les lots « P0 » ci-dessous ne commence avant `@biovigil/contracts@0.1.0` (jalon **C0**). Dès **C1** (`@biovigil/testing@0.1.0` : simulacres en mémoire, suite de tests de contrat, MSW), chaque module code et teste **sans M0 réel**.
2. **Un agent = un lot à la fois**, dans une branche, qui ne touche que les « fichiers possédés » du lot (`CLAUDE.md` §1).
3. **Couloirs** : chaque agent a un couloir principal (§6). Quand son couloir est bloqué, il prend le lot prêt de plus haute priorité ailleurs : (1) lots des jalons de démonstration dans l'ordre D1 → D7 (§11), (2) lots du chemin critique (§4), (3) plus longue chaîne restante.
4. **Registres** : toute règle d'échéance, tout événement et toute décision de contrat sont d'abord inscrits dans `04_registres_transverses.md` ; la CI (M0-59) refuse un écart.
5. **Aucune transmission réelle** à Santé Canada avant les prérequis externes du §9 et la qualification du canal par M7 (barrière M6 §11.1).

## 2. Chiffres clés
| Module | Lots | Jours-agent | REQ | Règles d'échéance actives (04 §2) | Événements publiés (04 §3) |
|---|---|---|---|---|---|
| M0 Socle | 59 | 102 | 66 | 6 | 38 |
| M1 ICSR et E2B | 38 | 67,5 | 43 | 18 | 29 |
| M2 Rapports, signaux | 22 | 40,5 | 36 | 29 | 29 |
| M3 Littérature | 16 | 28,5 | 23 | 11 | 9 |
| M4 Rappels, pénuries, RSD | 23 | 57 | 61 | 40 | 40 |
| M5 Homologations, veille | 42 | 72,5 | 28 | 22 | 35 |
| M6 Soumissions | 30 | 60 | 37 | 11 | 25 |
| M7 Qualité, validation, Loi 25 | 33 | 71,5 | 42 | 21 | 26 |
| Intégration (INT, §3) | 4 | 8 | — | — | — |
| **Total** | **267** | **507,5** | **336** | **158** | **231** |

## 3. Vagues de construction

### Vague 0 — « contrats d'abord » (J0 → C0 ≈ J4,5 ; C1 ≈ J8)
| Ordre | Lots M0 (🔑) | Sortie |
|---|---|---|
| 1 | M0-01 monodépôt et CI | `pnpm`, Turborepo, CI, Docker Compose de dev |
| 2 | M0-02 contrats socle → M0-03 interfaces des services (en parallèle : M0-04 schéma `core.prisma`, M0-10 coquille web et i18n) | 0.1.0-rc.1 |
| 3 | **M0-59** décisions d'intégration (énumérations A19, `EsignProof`, `SearchRecordService`, formes d'échéance, rôles, lint des registres) | **C0** : `@biovigil/contracts@0.1.0` + `core.prisma` migré |
| 4 | M0-05 événements, M0-06 calcul pur des échéances, M0-09 coquille API | — |
| 5 | M0-07 et M0-08 simulacres | **C1** : `@biovigil/testing@0.1.0` |

**Lots « P0 » démarrables en vague 0** (ne dépendent que de M0-01 ou de C0, sur simulacres) : M1-05 à M1-12 (`packages/e2b`, aucun besoin de M0), M1-01, M2-01, M2-02, M3-01, M3-02, M4-00, M4-01, M4-02, M4-11, M5-01, M5-02, M6-01, M6-02, M6-09, M6-13a, M6-27, M7-01 à M7-04, M7-08, M7-30. Les lots de contrats des modules (M1-01, M2-02, M3-02, M4-00, M5-02, M6-02, M7-04) **reprennent les décisions de `04` §1** au lieu de rouvrir les demandes.

### Vague 1 — implémentations (≈ J8 → J60 selon N)
- M0 : flux A (identité), B (audit, sécurité), C (documents, signatures, export), D (éditeur), E (import, recherche, référentiels), F (échéances, tâches, notifications), G (administration) — 7 flux sans fichier partagé.
- Modules : schémas et domaines (M1-02 à M1-34, M2-03 à M2-20, M3-03 à M3-14, M4-03 à M4-16, M5-03 à M5-30, M6-03 à M6-22, M7-05 à M7-26), contre les simulacres puis contre M0 réel dès que le service est livré.
- **INT-01** (harnais de bout en bout commun : Docker Compose de toutes les applications, simulateur M6, jeu synthétique commun `seed:synthetic`) dès M0-08 et M6-13a.

### Vague 2 — écrans, adaptateurs inter-modules, démonstrations
- Écrans (M1-20, M1-36, M4-17 à M4-20, M5-31 à M5-39, M6-23 à M6-26, M7-27 à M7-29, M2-21, M3-15), adaptateurs (M2-06 sur M1-32, M2-10 et M4-21 sur M6, M3-10 sur M1-38, M6-16 sur M1-09).
- **INT-02** (démo D2) et **INT-03** (démos D3 à D5).

### Vague 3 — acceptation, qualification, version candidate
- Suites d'acceptation : M0-55, M1-35, M2-22, M3-16, M4-22, M5-40, M6-28, M7-31 ; M0-54 (import initial Biomed), M0-56, M0-57, M0-58 ; M1-37 (mode dégradé).
- **INT-04** (recette d'intégration, version candidate gelée, IQ/OQ en environnement de validation) → **M7-32** (dossier de validation, VSR) et **M7-33** (EFVP initiale) → PQ par les utilisateurs de Biomed.

### Lots d'intégration (propriété de l'agent intégrateur ; 8 j-agent)
| ID | Titre | Dépend de | Fichiers possédés | Est. | Critères de fin |
|---|---|---|---|---|---|
| INT-01 | Harnais E2E commun | M0-08, M6-13a | `docker/e2e/**`, `tests/e2e-cross/harness/**`, `packages/db/seed/synthetic-cross/**` | 2 | `docker compose -f docker/e2e up` démarre web, api, worker, simulateur M6 ; jeu synthétique sans PII réelle |
| INT-02 | Démo D2 : premier cas grave déclaré en E2B de bout en bout (bac à sable) | M1-27, M6-16, M0-25, M0-27, M0-45, INT-01 | `tests/e2e-cross/d2-icsr-e2b/**` | 2 | Scénario Playwright vert (§11, D2) ; REQ-M1-002, 005, 037, 039 et REQ-M6-008, 025 référencés |
| INT-03 | Démos D3 à D5 : rappel de type I (24 h/72 h), vol de stupéfiant (24 h/72 h), RSA compilé depuis M1 et M3 | M4-07, M4-14, M2-08, M3-14, M6-15, M6-17, INT-01 | `tests/e2e-cross/d3-d5/**` | 2,5 | Trois scénarios verts ; échéances `met` par le module propriétaire (INT-03) |
| INT-04 | Recette d'intégration et version candidate | M0-55, M1-35, M2-22, M3-16, M4-22, M5-40, M6-28, M7-31, M7-11, INT-02, INT-03 | `docs/validation/integration/**` | 1,5 | Matrice consolidée sans REQ `confirmé` orphelin ; registres 04 verts en CI ; IQ/OQ exécutées |

## 4. Chemin critique
- **Théorique (agents illimités, sans surcoût) : ≈ 30 jours ouvrés** : M0-01 → M0-02 → M0-03 → M0-59 (C0, J4,5) → M4-00 → M4-02 → M4-05 → M4-06 → M4-07 → M4-08 / M4-09 → M4-17 → M4-22 → INT-04 → M7-32.
- **Chaîne quasi critique M1** (≈ 27 j) : C0 → M1-01 → M1-02 → M1-03 → M1-19 → M1-21 → M1-26 → M1-27 → M1-28 → M1-35 → INT-04. Elle porte la démo D2.
- **Chaîne E2B** : M1-05 → M1-06 / M1-07 → M1-09 (profil Santé Canada et R2) → M6-16 (canal CVP) ; elle dépend aussi du prérequis externe P-03 (tests du TPMO) pour la production.
- En pratique, **le chemin critique est la capacité** (507,5 j-agent) dès que N ≤ 8 : la durée suit la charge (§6), pas la chaîne.

## 5. Graphe des dépendances entre groupes de lots

```mermaid
flowchart LR
  subgraph V0["Vague 0 — contrats d'abord"]
    M001[M0-01 monodépôt] --> M003[M0-02/03 contrats] --> M059[M0-59 décisions 04 §1 = C0]
    M001 --> M004[M0-04 core.prisma]
    M003 --> M008[M0-05..08 simulacres = C1]
  end
  M001 --> E2B[M1-05..12 packages/e2b]
  M059 --> F1[Fondations modules : schémas + contrats\nM1-01..04, M2-01/02, M3-01/02, M4-00..03, M5-01/02, M6-01/02, M7-01..04]
  M004 --> F1
  M008 --> M0V1[M0 vague 1 : flux A..G]
  M008 --> DOM[Domaines modules\nM1-13..34, M2-03..20, M3-03..14, M4-04..16, M5-03..30, M6-03..22, M7-05..26]
  F1 --> DOM
  E2B --> M609[M1-09 profil SC + R2] --> M616[M6-16 canal CVP]
  M1C[M1-01 contrat M1] --> M206[M2-06 compilation M1]
  M6C[M6-02 contrat M6] --> M210[M2-10 / M4-21 / M7-21 clients M6]
  M0V1 --> M022[M0-22 espace inspecteur] --> M722[M7-22 mode inspecteur]
  M138[M1-38 cas depuis la littérature] --> M310[M3-10 transmission à M1]
  DOM --> UI[Écrans et tableaux de bord]
  M008 --> INT01[INT-01 harnais E2E]
  M616 --> INT02[INT-02 démo D2 E2B]
  M0V1 --> INT02
  INT01 --> INT02
  DOM --> INT03[INT-03 démos D3-D5]
  INT01 --> INT03
  UI --> ACC[Acceptation M0-55, M1-35, M2-22, M3-16, M4-22, M5-40, M6-28, M7-31]
  INT02 --> INT04[INT-04 version candidate]
  INT03 --> INT04
  ACC --> INT04 --> M732[M7-32 dossier de validation + VSR] --> PQ[PQ Biomed puis production]
  M733[M7-33 EFVP initiale] --> PQ
```

**Dépendances inter-modules à respecter** (les autres liens passent par les contrats et les simulacres) :
| Lot consommateur | Attend | Nature |
|---|---|---|
| M2-06 compilation | M1-01 (contrat), puis M1-32 (API agrégée réelle) | contrat puis intégration |
| M3-10 transmission | M1-01 (contrat), puis M1-38 (création depuis la littérature) | contrat puis intégration |
| M3-14 synthèse de période | M2-02 (événement `safety.report.data_locked`) | contrat |
| M1-16 connecteurs | M4 (contrat `supply.complaint.*`), M5-18 (extrait CV) | contrat puis intégration |
| M4-14 incidents RSD | M1-01 (événement `icsr.case.special_situation_flagged`) | contrat (INT-05) |
| M4-13 pénuries | M5-17 (connecteur HPS) | intégration (INT-14) |
| M2-10, M4-21, M5-05, M7-21 | M6-02 (contrat), puis M6-03/M6-12 | contrat puis intégration |
| M6-16 canal CVP | M1-09 (profil Santé Canada), M6-13, M6-14 | intégration |
| M6-29 dossier de validation M6 | M7-08 (gabarits de validation) | document |
| M7-22 mode inspecteur | M0-22 (sessions inspecteur) | intégration (INT-08) |
| M7-23 tableau GUI-0063 | événements de M0 à M6 (registre 04 §3) | contrat |
| Tous les écrans | M0-10 (coquille web), M0-48/49 (files, accueil) | intégration |

## 6. Répartition suggérée selon le nombre d'agents simultanés
Charges en jours-agent (j-a) ; durée simulée avec 20 % de surcoût (revue, fusion, attente) et priorité aux jalons (§10).

### N = 4 (≈ 127 j-a par agent) — durée ≈ 154 jours ouvrés (≈ 31 semaines, ≈ 7 mois)
| Agent | Couloir principal | Charge |
|---|---|---|
| A | M0 entier + INT-01 à INT-04 + M7 Loi 25 et continuité (M7-03, 24, 25, 26, 29, 33) | ≈ 123 |
| B | M1 + M3 + M6 E2B (M6-13a, 13, 14, 16) + M7 traçabilité (M7-01, 04 à 07, 10, 11, 27, 31) | ≈ 124 |
| C | M2 + M4 + M7 qualité (M7-02, 13 à 23, 28) | ≈ 127 |
| D | M5 + M6 (reste) + M7 validation (M7-08, 09, 12, 30, 32) | ≈ 134 |

### N = 6 (≈ 85 j-a par agent) — durée ≈ 104 jours ouvrés (≈ 21 semaines, ≈ 5 mois)
| Agent | Couloir principal | Charge |
|---|---|---|
| A | M0 vague 0, flux A, B, G, vague 2 + M7 traçabilité et validation | ≈ 78 |
| B | M0 flux C, D, E, F + M7 Loi 25 + INT + M6 E2B | ≈ 84,5 |
| C | M1 + M7 qualité (M7-02, 13, 14, 15) + M6 profil (M6-03, 04, 05) | ≈ 84 |
| D | M2 + M3 + M7 qualité (M7-16 à 23, 28) | ≈ 89,5 |
| E | M4 + M6 schéma, contrats, paquets et canaux (M6-01, 02, 06 à 12, 15, 17 à 19) | ≈ 87 |
| F | M5 + M6 (M6-20 à 29) | ≈ 84,5 |

### N = 8 (≈ 63 j-a par agent) — durée ≈ 80 jours ouvrés (≈ 16 semaines, ≈ 4 mois)
| Agent | Couloir principal | Charge |
|---|---|---|
| A | M0 vague 0, flux A, B, G, vague 2 + INT | ≈ 56,5 |
| B | M0 flux C, D, E, F + M7 Loi 25 et continuité | ≈ 66,5 |
| C | M1 | ≈ 67,5 |
| D | M2 + M3 | ≈ 69 |
| E | M4 + 8 j de connecteurs M5 | ≈ 65 |
| F | M5 (sauf connecteurs prêtés) | ≈ 64,5 |
| G | M6 | ≈ 60 |
| H | M7 traçabilité, validation, qualité | ≈ 58,5 |

Au-delà de 8 agents, le gain baisse vite : la durée minimale théorique est d'environ 30 jours ouvrés (§4) et la capacité de revue humaine (AQ, PV, RQ) devient le goulot. Prévoir au moins **un réviseur humain pour 3 à 4 agents** et une revue AQ hebdomadaire des lots marqués REQ.

## 7. Protocole de branches, de revue et de fusion
1. **Branche** : `feat/<module>-<NN>-<slug>` depuis `main` à jour (ex. `feat/m4-14-incidents-rsd`) ; lots d'intégration : `int/<NN>-<slug>`. Une branche ne contient qu'un lot.
2. **Propriété** : `CODEOWNERS` dérivé des colonnes « Fichiers possédés » ; `packages/contracts/**` et `packages/db/schema/core.prisma` exigent l'approbation de l'agent M0 ; `docs/specs/04_registres_transverses.md` exige l'intégrateur.
3. **Demande de fusion** (PR) : titre `[M4-14] Incidents RSD` ; description = critères de fin du lot, REQ couverts, `RULE_CODE` et événements ajoutés (avec la ligne du registre 04), migrations ajoutées, captures des écrans.
4. **Barrières CI** (toutes bloquantes) : lint et types ; tests unitaires et de contrat ; couverture ≥ 80 % sur délais, XML et calculs réglementaires ; **lint des registres** (préfixes d'événements, unicité des `RULE_CODE`, consommateurs publiés : M0-59) ; différence de contrats OpenAPI et TypeScript (M0-51 : changement incompatible = version majeure) ; `prisma validate` + `migrate deploy` sur base vierge et sur la base de `main` ; « canari PII » (aucune PII dans journaux, charges utiles, notifications) ; matrice REQ (M7-07).
5. **Revue** : un agent d'un autre couloir relit (revue croisée), puis un humain pour tout lot qui touche une règle d'échéance, une signature, une PII ou une transmission. L'auteur ne fusionne jamais sa propre PR.
6. **Fusion** : par **file de fusion** (merge queue) en *squash*, rebasage automatique ; une PR qui échoue après rebasage sort de la file.
7. **Contrats** : versions mineures de `@biovigil/contracts` publiées au plus deux fois par semaine (mardi et jeudi) ; un module épingle une plage `^0.x` ; pendant la vague 1, les contrats sont **gelés** sauf ajout compatible.
8. **Questions réglementaires** : jamais tranchées dans une PR ; ajout à `annexes/QUESTIONS_OUVERTES.md` + flag réglé sur la valeur prudente.

## 8. Gestion des conflits de migration Prisma
1. **Fichiers séparés** : `core.prisma` (M0 seulement) ; chaque module a ses fichiers préfixés (`m1-icsr.prisma`, `m2.prisma`, `m4/m4_*.prisma`, `m7_*.prisma`…). Aucune relation Prisma vers `core.prisma` : colonnes `…_id` + clés étrangères SQL dans la migration du module (`01` §3).
2. **Une migration par lot**, nommée `<horodatage>_<module>_<lot>_<slug>` (ex. `20270112093000_m4_14_rsd_incidents`), **générée seulement après rebasage sur `main`** (`prisma migrate dev --create-only`), jamais à l'avance.
3. **Conflit** (deux PR créent des migrations, ou `migration_lock`/l'historique diverge) : la PR la plus récente supprime sa migration non fusionnée, rebase, régénère, relance la CI. Une migration fusionnée n'est **jamais** modifiée : on corrige par une nouvelle migration.
4. **Sérialisation** : la file de fusion ne fusionne qu'une PR contenant une migration à la fois ; la CI rejoue toutes les migrations depuis zéro et depuis l'état de `main`, puis compare le schéma (`prisma migrate diff`) au schéma déclaré.
5. **Fichiers Prisma partagés au sein d'un module** : un seul lot à la fois, dans l'ordre fixé par la spec (ex. M4 : `m4_complaints.prisma` M4-05 → M4-06 ; `m4_rsd.prisma` M4-14 → M4-16 → M4-15).
6. **Énumérations communes** : jamais modifiées par un module ; demande de contrat → lot M0 (version mineure) → le module rebase.
7. **SQL brut** (déclencheurs d'ajout seulement, `REVOKE`, index partiels, FK vers `core`) dans le même dossier de migration ; les FK vers `core` supposent la migration M0 correspondante déjà fusionnée (la CI le vérifie).
8. **Données d'amorçage** idempotentes (`seed/<module>/**`), sans PII réelle.

## 9. Prérequis externes de Biomed
À lancer **dès J0** : les délais des tiers ne sont pas maîtrisés et dépassent souvent la durée de construction. Le développement continue sur simulateurs ; la **mise en production** est bloquée tant qu'un prérequis marqué « oui » n'est pas levé.

| # | Prérequis | Responsable Biomed | Interlocuteur | Lots dépendants | Bloquant pour la production |
|---|---|---|---|---|---|
| P-01 | **Inscription CESG** : compte ESG de la FDA (essai puis production), lettre de non-répudiation, certificat X.509 v3 pour l'AS2, envoi d'essai vers le centre « HC », confirmation que l'USP et l'API NextGen acheminent vers HC | AR + TI | FDA ESG ; ereview@hc-sc.gc.ca | M6-04 (barrière), M6-05, M6-13, M6-15 | oui (soumissions CESG directes ; repli : aucun, le paquet manuel exige aussi le compte) |
| P-02 | **REP** : numéro de compagnie (modèle CO), lignes directrices sur demande (eCTD, non-eCTD, REP), numéros de dossier ≤ 8 semaines avant chaque dépôt | AR | Santé Canada (eReview) | M6-03, M6-06, M6-07, M6-08, M6-10 | oui (CESG) |
| P-03 | **Tests E2B avec Santé Canada** : inscription au TPMO, spécifications régionales, version R2/R3, identifiants, tests puis production | PV + TI | tpmo_bgpc@hc-sc.gc.ca | M1-09 (profil `HC_CV_FORMAT`), M6-16, INT-02 en production | oui (déclaration électronique ; repli légal : CIOMS I par télécopieur, M1-30, M6-19) |
| P-04 | **Licence MedDRA** (abonnement MSSO, tarif, versions EN/FR) | PV | MSSO | M1-13, M1-14 (fichiers réels ; dev sur fichiers fictifs) | oui |
| P-05 | **Microsoft Entra ID** : inscription de l'application OIDC, accès conditionnel MFA (contexte d'authentification), claim de preuve MFA (`amr`/`acrs`), comptes de service, boîte partagée Graph | TI | Microsoft (locataire Biomed) | M0-11, M0-12, M0-25, M0-15, M1-15, M6-17 | oui (dev sur IdP simulé) |
| P-06 | **Licence TipTap** (extensions « Comments », « Track changes », « Collaboration » : libres ou payantes) | Achats + agent M0 | Tiptap | M0-31, M0-32 (sinon extensions maison) | non (repli maison prévu) ; **à trancher avant M0-31** |
| P-07 | **EFVP Loi 25 — hébergement** (région principale Canada Est ; tout service, réplication ou sauvegarde hors Québec) + ententes avec l'hébergeur | Responsable Loi 25 + TI | Microsoft Azure ou autre hébergeur | M0-18, M0-52, M7-11 (IQ région), M7-24, M7-33 ; barrière `M7_EFVP_BEFORE_GO_LIVE` | oui |
| P-08 | **EFVP Loi 25 — Rusan Pharma (Inde)** + avenant à la SDEA (clauses art. 17) ; `DataTransferAuthorization` | Responsable Loi 25 + `pv_head` | Rusan Pharma | M0-28 (`TransferGuard`), M1-29 (échanges partenaires) | oui (pour tout échange de PII avec Rusan) |
| P-09 | **EFVP Loi 25 — transit FDA ESG (États-Unis)**, Microsoft 365, fournisseur de télécopie | Responsable Loi 25 + TI | FDA, Microsoft, fournisseur | M6-13, M6-15, M6-17, M6-19, M0-47 (courriel) | oui (canaux concernés) |
| P-10 | **Confirmation des services en Azure Canada Est** (PostgreSQL 16 géré, Redis, conteneurs, stockage immuable, HSM, sauvegardes) | TI | Microsoft | M0-18, M0-52, infra | oui (sinon P-07 couvre la région de repli) |
| P-11 | **BSC** : comptes du portail SSCP (personne officielle), adresses confirmées (rapport mensuel, destructions, licences, permis), modèle de rapport mensuel de la SSN, acceptation de la signature électronique | RQ | BSC | M4-14, M4-15, M4-16, M6-18, M6-17 | oui (RSD) |
| P-12 | Compte du site **Pénuries de produits de santé Canada** (et documentation de l'API) | AR | healthproductshortages.ca | M6-18, M5-17, M4-13 | oui (pénuries) |
| P-13 | Portail de l'**INESSS**, contacts **RAMQ** et **APP** | AR | INESSS, RAMQ, APP | M6-18, M6-17, M5-23 à M5-25 | non (repli manuel) |
| P-14 | **Formulaires de Santé Canada** obtenus par courriel (changement important, mesures étrangères, note au réviseur RSA, gabarit CRPS, FRM-0356) | PV + AR | Santé Canada | M2-07, M2-16, M2-17, M2-20, M4-11 | oui (gabarits officiels) |
| P-15 | **NCBI** (enregistrement `tool`/`email`, clé API) ; licence **Embase** | PV | NCBI ; Elsevier | M3-04, M3-06 | non (repli manuel) |
| P-16 | **Désignations** : responsable de la protection des RP, PSQ (`qhp`) et suppléants, RQ/RQS, responsable PV et suppléant | Direction | — | M0-42, M7-18, M2 et M3 (signatures PSQ), M4 (signatures RSD) | oui |
| P-17 | **SOP Biomed** fixant les délais internes (triage, revues, CAPA, relances) | AQ | — | flags des règles « internes » (04 §2) | non (valeurs prudentes par défaut) |

## 10. Estimation totale et durée
- **Effort** : 499,5 j-agent pour les 263 lots de modules + 8 j-agent pour 4 lots d'intégration = **507,5 j-agent, 267 lots**.
- **Méthode** : graphe des dépendances extrait du §14 de chaque spec (dépendances explicites ; « M0 core/contrats » = C0 ; « M0 documents/deadlines/RBAC » = C1 ; « tous » = lots du module), ordonnancement par liste avec N agents, priorité aux jalons puis à la plus longue chaîne restante, surcoût de 20 % (revue, fusion, rebasage, attente).
- **Durées** (jours ouvrés depuis J0) :

| N agents | Durée jusqu'au VSR (M7-32) | Version candidate (INT-04) | ≈ Semaines | Commentaire |
|---|---|---|---|---|
| 4 | 154 | 147 | 31 (≈ 7 mois) | Capacité saturée ; agent D le plus chargé |
| 6 | 104 | 100 | 21 (≈ 5 mois) | Recommandé : bon équilibre revue humaine / parallélisme |
| 8 | 80 | 77 | 16 (≈ 4 mois) | Exige 2 à 3 réviseurs humains |
| ∞ | 30 | 27 | 6 | Borne théorique (chemin critique) |

Ces durées couvrent la construction et la qualification technique (IQ/OQ). La **PQ par les utilisateurs** (2 à 4 semaines selon la disponibilité de Biomed, à planifier) et les **prérequis externes** du §9 s'y ajoutent ; P-01, P-03 et P-07 sont les plus susceptibles de fixer la date de mise en production.

## 11. Jalons de démonstration
Dates simulées (jours ouvrés depuis J0) pour N = 4 / 6 / 8 ; « au plus tôt » = agents illimités.

| Jalon | Démonstration | Lots requis | Au plus tôt | N = 4 | N = 6 | N = 8 |
|---|---|---|---|---|---|---|
| C0 | Contrats 0.1.0 publiés, `core.prisma` migré | M0-01 à M0-04, M0-59 | 4,5 | 6,6 | 5,4 | 5,4 |
| C1 | Simulacres : chaque module teste sans M0 réel | M0-05 à M0-08 | 7 | 14,4 | 8,4 | 8,4 |
| D1 | Premier document créé → révisé → approuvé → PDF/A signé (WORM) dans le socle réel | M0-23 à M0-27, M0-35 | 14,5 | 17,4 | 17,4 | 17,4 |
| **D2** | **Premier cas grave déclaré en E2B de bout en bout, en bac à sable** : formulaire d'EI → validité et jour 0 → cas → codage MedDRA (fichiers fictifs) → triage grave → échéance `M1_HC_SERIOUS_DOMESTIC_ADR_15D` → revue et approbation signées (OIDC frais) → XML E2B valide (XSD + règles) → `POST /m6/submissions` → canal CVP vers le simulateur → ACK AA → `markMet` avec `metAt` = réception officielle | INT-02 et ses dépendances | 19,5 | 33 | 25,2 | 23,4 |
| D3 | Rappel de type I : décision signée → FRM-0356 en 24 h et stratégie en 72 h (mode paquet / courriel simulé) → lancement bloqué sans copie des communications | INT-03 (M4-07, M6-15, M6-17) | 23,5 | 50,4 | 42,6 | 37,8 |
| D4 | Vol de stupéfiant signalé dans un cas M1 → incident RSD → police 24 h → ministre 72 h (INT-05) | INT-03 (M4-14, M1-33) | 23,5 | 50,4 | 42,6 | 37,8 |
| D5 | RSA compilé depuis M1 (API agrégée) et M3 (synthèse), conclusion sur le changement important, signé PSQ | INT-03 (M2-08, M3-14) | 23,5 | 50,4 | 42,6 | 37,8 |
| D6 | Tableau des homologations, glissement d'un jalon et VAN recalculée, rapport mensuel au PDG | M5-28, M5-30, M5-32 | 17 | 58,2 | 42,6 | 36,6 |
| D7 | Matrice de traçabilité générée et barrière de déploiement | M7-07, M7-10 | 12,5 | 57,6 | 40,2 | 32,4 |
| RC | Version candidate gelée, IQ/OQ exécutées | INT-04 | 27 | 147 | 99,6 | 76,8 |
| VSR | Dossier de validation et EFVP initiale signés : prêt pour la PQ | M7-32, M7-33 | 30 | 150,6 | 103,2 | 80,4 |
