# Plan de validation consolidé de BioVigil v1 — BROUILLON

> Brouillon INT-04, non approuvé. Complète `docs/validation/m0-oq-evidence/plan-de-validation.md` (socle M0)
> et les plans par module (ex. `docs/validation/m6/plan-validation-m6.md`).

## 1. Objet et périmètre

BioVigil est un logiciel sur mesure (GAMP catégorie 5) qui appuie la pharmacovigilance et les affaires
réglementaires de Biomed (génériques, Québec). Version validée : `1.0.0-rc.1` (commit de la version
candidate : voir le VSR). Modules : M0 socle, M1 cas individuels, M2 rapports et signaux, M3 veille
bibliographique, M4 rappels, pénuries et RSD, M5 homologations et veille réglementaire, M6 soumissions,
M7 qualité, validation et Loi 25, M8 statistiques (spec v0.2, validation de Biomed attendue : exigences « à confirmer »).

## 2. Approche

Approche fondée sur le risque (ICH Q9, Annexe 11, PI 041-1, GAMP 5) : l'effort de test est proportionnel à la
cote de risque de `evaluation-risques.md`. Le cycle suit M7 §3.1 : candidat gelé, IQ, OQ, PQ, VSR.

| Étape | Qui | Preuve | État |
|---|---|---|---|
| Spécification (URS, REQ) | agents, revue AQ | specs `docs/specs/**`, `urs-consolidees.md` | rédigée |
| Tests automatisés (unitaires, acceptation, Playwright) | agents | matrice REQ ↔ tests | exécutés en local (VSR §3) |
| IQ | TI + AQ | `tools/iq`, rapport `TPL-M7-IQ` | **à exécuter** en environnement de validation (Azure Canada Est) |
| OQ | AQ | `protocoles.md`, suites automatisées | exécutée en local ; à rejouer en validation |
| PQ | utilisateurs de Biomed (2 à 4 semaines) | scripts manuels | **non commencée** |
| VSR | détenteur du système, AQ | `vsr-brouillon.md` | brouillon |

## 3. Critères d'acceptation

1. Chaque REQ confirmé est couvert par au moins un test exécutable (barrière CI de traçabilité, 0 dérogation).
2. IQ conforme (IQ-01 à IQ-10) en environnement de validation.
3. Aucune déviation de validation critique ouverte ; risques résiduels acceptés par l'AQ.
4. Prérequis externes bloquants levés (`../integration/PIECES_MANQUANTES.md`).
5. EFVP initiale approuvée par le responsable de la protection des renseignements personnels.

## 4. Limites de la validation

Aucun service externe réel n'a été exercé (CESG, E2B Santé Canada, MedDRA, Entra ID, BSC, PubMed) : tous sont
simulés (prérequis P-01 à P-05, P-11 à P-15). Les gabarits officiels de Santé Canada sont provisoires (P-14).
Les données de test sont 100 % synthétiques.
