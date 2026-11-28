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
| C0 | M0-01 → M0-04, M0-59 | ✅ atteint le 2026-11-28 | — |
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
| M0-02, 03, 59, 05 Contrats (C0) | agent M0-contrats | `feat/m0-02-contrats` | ✅ fusionné — `@biovigil/contracts@0.1.0` | — |
| M0-04 `core.prisma` (C0) | agent M0-db | `feat/m0-04-core-prisma` | ✅ fusionné — 54 tables, 42 énumérations, 52 tests | — |
| M0-10 Coquille web, i18n, UI | agent M0-web | `feat/m0-10-coquille-web` | ✅ fusionné — FR/EN, axe-core sans violation | — |
| M1-05 à 12 `packages/e2b` | agent M1-e2b | `feat/m1-05-e2b` | ✅ fusionné — 137 tests, 99 % lignes | ⚠️ XSD officielles ICH non obtenues (accès réseau refusé) : validé contre un schéma de test seulement ; correspondances HL7 marquées « non vérifiées » |
| M0-06 → M0-08 Échéances, simulacres métier (C1) | agent M0-échéances | `feat/m0-06-echeances` | 🔄 en cours | — |
| M0-07 → M0-09 Simulacres plateforme, coquille API (C1) | agent M0-plateforme | `feat/m0-07-simulacres-plateforme` | 🔄 en cours | — |
| M1-01 Contrats M1 | agent M1-contrats | `feat/m1-01-contrats` | 🔄 en cours | — |
| M4-00 Contrats M4 | agent M4-contrats | `feat/m4-00-contrats` | 🔄 en cours | — |
| M6-02 Contrats M6 | agent M6-contrats | `feat/m6-02-contrats` | 🔄 en cours | — |
| Spec M8 | orchestrateur | `docs/m8-spec` | ✅ fusionné (spec proposée) | approbation Biomed |

## Demandes de contrat ouvertes
- `2026-11-28-m8-prefixe-stats.md` (en attente de l'approbation M8)
- `2026-11-28-m8-api-agregats.md` (en attente de l'approbation M8)

## Prérequis externes (03 §9)
État inconnu pour P-01 à P-17 : à fournir par Biomed.

## Blocages et risques
| # | Sujet | Impact | Action attendue |
|---|---|---|---|
| B-01 | Paquet officiel ICH E2B(R3) (XSD, listes de codes, instances de référence) non téléchargeable depuis ce conteneur | La structure XML E2B n'est pas encore vérifiée contre la norme ; D2 en production impossible tant que ce n'est pas fait | Déposer le ZIP ICH dans `packages/e2b/ich-package/` puis lancer `scripts/fetch-ich-package.ts` |
| B-02 | Pas de démon Docker dans le conteneur de construction | MinIO, Gotenberg, Tika non disponibles localement ; adaptateurs testés avec des doublures (LibreOffice local pour le PDF/A) | Rien à faire en dev ; à valider en environnement de validation (IQ) |
| B-03 | Pas de dépôt GitHub distant | Le travail n'existe que dans ce conteneur éphémère ; la CI GitHub Actions n'a jamais tourné | Créer le dépôt et me le donner |
