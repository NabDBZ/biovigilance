# BioVigil — Guide de construction de la plateforme de pharmacovigilance de Biomed

Ce guide sert de spécification à **Claude Code** pour construire, avec plusieurs agents en parallèle, une application web qui permet à Biomed de :

1. suivre les **déclarations d'effets indésirables** (cas individuels) jusqu'à leur transmission à Santé Canada ;
2. produire les **rapports de pharmacovigilance** (sommaires annuels, rapports sur demande, signaux, mesures étrangères) ;
3. tenir la **veille bibliographique** et en garder la preuve ;
4. gérer les **rappels, pénuries, plaintes qualité et incidents de substances désignées** ;
5. suivre **nos homologations de génériques** (DIN, présentations administratives, licence RSD, LEPP, RAMQ) et la veille réglementaire et concurrentielle, à partir de toutes nos recherches ;
6. **consulter la documentation antérieure**, **modifier les documents dans la plateforme**, les **signer**, les **exporter** et les **soumettre** directement quand le canal le permet ;
7. démontrer la **conformité** du système (validation, intégrité des données, Loi 25) lors d'une inspection.

## Comment lire ce guide
| Fichier | Rôle |
|---|---|
| `CLAUDE.md` | Règles obligatoires pour tous les agents (à copier à la racine du dépôt) |
| `01_architecture.md` | Pile technique, structure du dépôt, modules et préfixes d'événements, services transverses, règles d'échange entre modules, **hébergement et Loi 25 (§8)** |
| `02_modele_donnees_commun.md` | Entités partagées (propriété du module M0), v0.2 alignée sur M0 §5.2 |
| `03_plan_agents.md` | Vagues de construction, chemin critique, graphe des dépendances, répartition pour 4, 6 ou 8 agents, protocole de branches, de revue, de fusion et de migrations Prisma, jalons de démonstration, estimation, **prérequis externes de Biomed** |
| `04_registres_transverses.md` | Décisions sur les demandes de contrat, registre unique des règles d'échéance, registre des événements, index des REQ, rôles et matrice globale, corrections d'intégration. **Fait foi** en cas d'écart avec une spec de module |
| `modules/M0_socle.md` … `modules/M7_qualite_validation.md` | Une spécification complète par module (gabarit en 16 sections), avec ses lots de travail |
| `annexes/GABARIT_SPEC_MODULE.md` | Gabarit obligatoire d'une spec de module |
| `annexes/CONTEXTE_BIOMED.md` | Contexte de Biomed (produits, licences, partenaires, documentation antérieure) |
| `annexes/QUESTIONS_OUVERTES.md` | 78 questions à faire confirmer par écrit, regroupées par destinataire, avec la valeur prudente appliquée et le lot concerné |

## Chiffres clés (28 novembre 2026)
| Indicateur | Valeur |
|---|---|
| Modules | 8 (M0 à M7) |
| Exigences réglementaires `REQ-M<n>-NNN` | **336** (286 confirmées, 33 confirmées avec un paramètre à confirmer, 17 à confirmer ou internes) |
| Lots de travail | **267** (263 lots de modules + 4 lots d'intégration) |
| Effort estimé | **507,5 jours-agent** |
| Durée estimée (construction + IQ/OQ, hors PQ et prérequis externes) | ≈ 154 jours ouvrés avec 4 agents ; ≈ 104 avec 6 ; ≈ 80 avec 8 ; borne théorique ≈ 30 |
| Règles d'échéance actives | 158 (152 datées, 4 classes de conservation, 2 barrières) |
| Événements inter-modules | 231 (123 consommés, 108 de traçabilité) |
| Décisions de contrat | 28 demandes tranchées + 17 décisions d'intégration (`04` §1) |
| Prérequis externes de Biomed | 17, dont 13 bloquants pour la production (`03` §9) |

## Comment l'utiliser avec Claude Code
1. Créer le dépôt `biovigil`, copier ce dossier dans `docs/specs/` et `CLAUDE.md` à la racine.
2. Lancer d'abord l'agent **M0** sur ses lots « contrats d'abord » (M0-01 à M0-10 et M0-59 : interfaces, décisions de `04` §1, simulacres). Rien d'autre que les lots « P0 » de `03_plan_agents.md` §3 ne commence avant que `@biovigil/contracts@0.1.0` existe (jalon C0).
3. En parallèle, Biomed lance **dès le premier jour** les prérequis externes de `03_plan_agents.md` §9 (CESG, REP, TPMO, MedDRA, EFVP Loi 25, Entra ID, licence TipTap…).
4. Ensuite, lancer les agents selon la répartition choisie (`03_plan_agents.md` §6, pour 4, 6 ou 8 agents), chacun avec l'invite : « Lis CLAUDE.md, docs/specs/04_registres_transverses.md et docs/specs/modules/M<n>_*.md de ton couloir. Prends le prochain lot non commencé dont les dépendances sont terminées, en priorité ceux des jalons de démonstration. Respecte la Définition de terminé. »
5. Plusieurs agents peuvent travailler sur le même module si leurs lots sont marqués « parallélisables » et ne possèdent pas les mêmes fichiers.
6. Les questions réglementaires ouvertes sont listées dans `annexes/QUESTIONS_OUVERTES.md` : à faire confirmer par écrit avant la mise en production ; d'ici là, le code applique la valeur la plus prudente via un indicateur de configuration.

## Avertissement
Ce guide est fondé sur les sources officielles consultées en novembre 2026 (citées dans chaque module). Il ne remplace ni un avis juridique ni la validation du système par l'assurance qualité de Biomed. Aucune transmission réelle à Santé Canada ne doit être faite avant l'inscription de Biomed à la passerelle, les tests avec Santé Canada et la validation du système (module M7).
