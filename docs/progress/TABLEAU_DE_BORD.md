# Tableau de bord de la construction BioVigil

> Tenu par l'orchestrateur. Mis à jour à chaque fusion, blocage ou jalon.
> Dernière mise à jour : 2026-11-28 — **Vague 0 en cours.** Valeurs par défaut retenues en l'absence de réponse : 6 couloirs (03 §6), Azure Canada Est (à confirmer), prérequis externes réputés non levés (mode simulateur), ventes lues dans M4.

## Phase actuelle
| Phase | État | Commentaire |
|---|---|---|
| Phase 0 — lecture et plan | ✅ livrée | `docs/progress/PHASE0_LIVRAISON.md` |
| Vague 0 — contrats d'abord (C0, C1) | 🔄 en cours | 4 sous-agents en parallèle |
| Spec M8 — statistiques | 📝 soumise pour approbation | `docs/specs/modules/M8_statistiques.md` ; aucun code M8 avant approbation |

## Jalons
| Jalon | Lots | État | Date visée |
|---|---|---|---|
| C0 | M0-01 → M0-04, M0-59 | à faire | — |
| C1 | M0-05 → M0-08 | à faire | — |
| D1 | M0-23 → M0-27, M0-35 | à faire | — |
| D2 | INT-02 (premier cas grave E2B en bac à sable) | à faire | — |
| D3–D5 | INT-03 | à faire | — |
| D6 | M5-28, M5-30, M5-32 | à faire | — |
| D7 | M7-07, M7-10 | à faire | — |
| D8 (ajout) | Premier tableau de bord M8 sur données synthétiques | à faire | — |
| RC / VSR | INT-04, M7-32, M7-33 | à faire | — |

## Lots
| Lot | Agent | Branche | État | Bloqué par |
|---|---|---|---|---|
| M0-01 Monodépôt et CI | orchestrateur | `feat/m0-01-monodepot` | ✅ fusionné | — |
| M0-02, 03, 59, 05 Contrats (C0) | agent M0-contrats | `feat/m0-02-contrats` | 🔄 en cours | — |
| M0-04 `core.prisma` (C0) | agent M0-db | `feat/m0-04-core-prisma` | 🔄 en cours | — |
| M0-10 Coquille web, i18n, UI | agent M0-web | `feat/m0-10-coquille-web` | 🔄 en cours | — |
| M1-05 à 12 `packages/e2b` | agent M1-e2b | `feat/m1-05-e2b` | 🔄 en cours | XSD ICH à obtenir |
| M0-06, 07, 08, 09 (C1) | — | — | ⏳ prêt après M0-03 | M0-03 |
| Spec M8 | orchestrateur | `docs/m8-spec` | ✅ fusionné (spec proposée) | approbation Biomed |

## Demandes de contrat ouvertes
- `2026-11-28-m8-prefixe-stats.md` (en attente de l'approbation M8)
- `2026-11-28-m8-api-agregats.md` (en attente de l'approbation M8)

## Prérequis externes (03 §9)
État inconnu pour P-01 à P-17 : à fournir par Biomed.
