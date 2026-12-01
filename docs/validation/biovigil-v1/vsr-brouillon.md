# Rapport de validation (VSR) de BioVigil 1.0.0-rc.1 — BROUILLON

> **État : BROUILLON, NON SIGNÉ.** Rédigé par INT-04 (2026-12-01). Aucune signature `reviewed` (détenteur du
> système) ni `approved` (AQ) n'est apposée ; elles se font dans BioVigil (défi + MFA), jamais dans le dépôt.

## 1. Portée
Version candidate 1.0.0-rc.1 (modules M0 à M8). Plan : `plan-de-validation.md`; risques :
`evaluation-risques.md`; protocoles : `protocoles.md`; matrice : `../integration/matrice-consolidee.md`.

## 2. Résultats
- Tests automatisés exécutés en local : voir le CHANGELOG racine et le rapport INT-04. Couverture des REQ :
  320 confirmés sur 320 couverts, 0 dérogation.
- IQ : non exécutable hors Azure (`../integration/iq/README.md`). OQ : locale seulement. PQ : non commencée.

## 3. Écarts et pièces manquantes
Voir `../integration/PIECES_MANQUANTES.md` (prérequis P-01 à P-23). EFVP : brouillon non approuvé.

## 4. Fréquence de revue de la piste d'audit (PI 041-1 §9.3)
À fixer par l'AQ.

## 5. Décision de mise en production
**Vide.** Barrière `M7_EFVP_BEFORE_GO_LIVE` et barrière de version : **fermées**. Décision, nom, date et
signatures : à renseigner par le détenteur du système et l'AQ.
