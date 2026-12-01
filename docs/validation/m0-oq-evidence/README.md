# Dossier de preuves de qualification opérationnelle (OQ) du socle M0

Lot M0-58. Remis à M7 (qualité et validation), revu par l'AQ. **Aucune donnée réelle** : les
pièces signées par des tiers ou par la direction (ententes, EFVP, rapport de validation approuvé)
sont des **pièces à fournir** : le manifeste `dossier.json` les déclare `missing` tant qu'elles ne
sont pas déposées et signées dans BioVigil. La mise en production reste bloquée
(`release.go_live_allowed` = faux) tant qu'une pièce requise manque (REQ-M0-004, 006, 007, 055, 059).

| Pièce | Fichier | REQ | État |
|---|---|---|---|
| Plan de validation (approche fondée sur le risque, catégorisation GAMP) | `plan-de-validation.md` | REQ-M0-001, REQ-M0-004 | rédigée, à approuver (AQ) |
| Contrôles du §12.2 exécutés (OQ) | `controles-oq.md` | REQ-M0-002, 004 | rédigée, résultats par REQ |
| Calendrier d'évaluation périodique et rapports d'entrée | `evaluation-periodique.md` | REQ-M0-006 | rédigée, fréquence à confirmer (M7) |
| Inventaire des PII et des flux | `inventaire-pii-flux.md` | REQ-M0-055 | rédigée, EFVP à produire (M7) |
| Ententes avec les tiers (hébergeur, sous-traitant PV) | `ententes-tiers.md` | REQ-M0-007, 059 | **à signer** |
| Rapport de test de restauration (`TPL-CORE-RESTORE-TEST`) | généré par `runRestoreTest` | REQ-M0-044, 045 | à générer à la qualification |
| Inventaire du système signé (`/system/info`) | export à la mise en production | REQ-M0-003, 005 | à générer |

## Règle de mise en production

`evaluateGoLive` (`apps/api/src/m0-core/privacy/go-live.ts`) calcule `release.go_live_allowed` :
vrai seulement si toutes les pièces requises sont `signed` (EFVP approuvée par le responsable de la
protection des renseignements personnels, entente d'hébergement signée, rapport de validation
approuvé par l'AQ, etc.). Le manifeste `dossier.json` est vérifié par un test : empreintes SHA-256
des fichiers, pièces requises, REQ cités.
