# Dossier de validation initial de BioVigil v1 (lot M7-32) — BROUILLON

> **État : BROUILLON, NON APPROUVÉ.** Rédigé par INT-04 (2026-12-01) pour la version candidate
> `1.0.0-rc.1`. Aucune signature n'est apposée et aucune pièce n'est marquée approuvée. Seule
> l'assurance qualité (AQ) de Biomed peut approuver, **dans BioVigil** (défi + jeton OIDC frais).
> Gabarits : `docs/validation/templates/` (`TPL-M7-RISK`, `TPL-M7-PROTO`, `TPL-M7-MATRIX`, `TPL-M7-IQ`).

| Pièce | Fichier | Gabarit | Signatures requises | État |
|---|---|---|---|---|
| Plan de validation consolidé | `plan-de-validation.md` | — (complète `m0-oq-evidence/plan-de-validation.md`) | `reviewed`, `approved` (AQ) | brouillon |
| Évaluation des risques | `evaluation-risques.md` | `TPL-M7-RISK` | `authored`, `approved` | brouillon |
| URS consolidées | `urs-consolidees.md` | — | `reviewed`, `approved` | brouillon |
| Protocoles IQ/OQ/PQ | `protocoles.md` | `TPL-M7-PROTO` | `authored`, `reviewed`, `approved` | brouillon (PQ non exécutée) |
| Matrice de traçabilité v1 | `../integration/matrice-consolidee.md`, `../matrice.md` | `TPL-M7-MATRIX` | `reviewed`, `approved` | générée, à approuver |
| Rapport IQ | `../integration/iq/` | `TPL-M7-IQ` | `reviewed` | local seulement : non conforme (attendu) |
| Rapport de validation (VSR) | `vsr-brouillon.md` | — | `reviewed` (détenteur), `approved` (AQ) | brouillon, décision vide |

Pièces externes et signatures manquantes : `../integration/PIECES_MANQUANTES.md`. La barrière de mise en
production reste **fermée**.
