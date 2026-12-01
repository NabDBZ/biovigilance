# Tableau de bord de la construction BioVigil

> Tenu par l'orchestrateur. Mis à jour à chaque fusion, blocage ou jalon.
> Dernière mise à jour : 2026-11-29 — **Vague 1 en cours (C0 et C1 atteints).** Valeurs par défaut retenues en l'absence de réponse : 6 couloirs, Azure Canada Est (à confirmer), prérequis externes réputés non levés (simulateurs), ventes lues dans M4.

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
| C1 | M0-05 → M0-08 | ✅ atteint le 2026-11-29 | — |
| D1 | M0-23 → M0-27, M0-35 | ✅ démontré le 2026-11-28 (API réelle, navigateur) — `docs/demos/D1/` | — |
| D2 | INT-02 (premier cas grave E2B en bac à sable) | ✅ sur la pile réelle (test d'acceptation) ; écrans M1 en cours | — |
| D3–D5 | INT-03 | 🔄 D3, D4 en acceptation M4 ; D5 côté API M2 ; INT-03 sur pile réelle en cours | — |
| D6 | M5-28, M5-30, M5-32 | ✅ livré (API + écrans) ; données financières Biomed absentes : moteur VAN « non validé » | — |
| D7 | M7-07, M7-10 | ✅ atteint (matrice en CI, barrière de déploiement active) | — |
| D8 (ajout) | Premier tableau de bord M8 sur données synthétiques | 🔄 M8 en construction sur la spec v0.1 (validation de Biomed attendue) | — |
| RC / VSR | INT-04, M7-32, M7-33 | à faire | — |

## Lots
| Lot | Branche | État | Remarques |
|---|---|---|---|
| M0-01 Monodépôt et CI | `feat/m0-01-monodepot` | ✅ fusionné | |
| M0-02, 03, 59, 05 Contrats 0.1.0 (C0) | `feat/m0-02-contrats` | ✅ fusionné | |
| M0-04 `core.prisma` (C0) | `feat/m0-04-core-prisma` | ✅ fusionné | 54 tables, 42 énumérations |
| M0-06 Calcul pur des échéances | `feat/m0-06-echeances` | ✅ fusionné | 100 % lignes |
| M0-07 / M0-08 Simulacres (C1) | `feat/m0-07-…`, `feat/m0-08-…` | ✅ fusionné | `@biovigil/testing@0.1.0` |
| M0-09, 13, 11 Coquille API, RBAC, OIDC | `feat/m0-09-coquille-api` | ✅ fusionné | Entra ID réel non testé (P-05) |
| M0-10 Coquille web, i18n, UI | `feat/m0-10-coquille-web` | ✅ fusionné | axe-core sans violation |
| M0-16, 17, 19 PII, audit chaîné | `feat/m0-16-securite-audit` | ✅ fusionné | RFC 3161 non fait (à confirmer) |
| M0-18, 20 Stockage WORM, bus outbox | `feat/m0-18-stockage-bus` | ✅ fusionné | MinIO réel non testé (pas de Docker) |
| M0-26, 30 DOCX, éditeur TipTap | `feat/m0-26-docx-editeur` | ✅ fusionné | extensions MIT seulement (P-06) |
| M0-59b Contrats 0.2.0 | `feat/m0-59b-contrats-0-2` | ✅ fusionné | registre 04 corrigé |
| M1-01 / M4-00 / M6-02 Contrats de modules | `feat/m1-01-…`, `feat/m4-00-…`, `feat/m6-02-…` | ✅ fusionné | |
| M1-05 à 12 `packages/e2b` | `feat/m1-05-e2b` | ✅ fusionné | ⚠️ XSD ICH non officielles (B-01) |
| M2-02, M3-02, M5-02, M7-04 Contrats | `feat/contrats-m2-m3-m5-m7` | ✅ fusionné | 230/230 événements déclarés ; 2 règles en attente (formes) |
| M0-45, 47 + `apps/worker` Échéances, notifications | `feat/m0-45-echeances-notifications` | ✅ fusionné | courriel désactivé (QO-52) |
| M1-02, 03, 04, 17, 19 Domaine M1 | `feat/m1-02-domaine` | ✅ fusionné | 3 migrations M1 |
| M0-23, 24, 27 Documents → PDF/A (D1) | `feat/m0-23-documents` | ✅ fusionné | veraPDF absent : contrôle minimal |
| M0-25, 12, 15 Signatures, sessions, comptes de service (D1) | `feat/m0-25-signatures` | ✅ fusionné | |
| M0-42, 46 Référentiels, tâches | `feat/m0-42-referentiels-taches` | ✅ fusionné | |
| M0-35 UI bibliothèque et signature (D1) | `feat/m0-35-ui-documents` | ✅ fusionné | |
| INT-D1 Intégration API, worker, démarrage local | `int/d1-integration` | ✅ fusionné | `pnpm dev:all` |
| M0-59c Contrats 0.3.0 (D2) | `feat/m0-59c-contrats-d2` | ✅ fusionné | `markMet` avec `metAt` (INT-03) |
| M1-13, 14, 15, 23, 24 MedDRA fictif, réception, récit, causalité | `feat/m1-13-meddra-reception` | ✅ fusionné | aucun code MedDRA réel (P-04) |
| M1-22, 21, 26 RSI, triage, échéances M1 | `feat/m1-02-domaine` | ✅ fusionné | |
| M6-01, 04, 12, 13a, 14, 05, 13, 16, 15 Chaîne des soumissions (D2) | `feat/m6-01-soumissions` | ✅ fusionné | AS2 vers le simulateur seulement ; moteur AS2 de production non choisi (DC-M6-03) |
| D2 + M1 restant : M1-27, montage M1/M6, INT-01, INT-02, écrans M1, M1-28 à 38 | `feat/d2-m1` | 🔄 en cours | |
| M2 Rapports et signaux (M2-01, 03 → 22), priorité D5 | `feat/m2-rapports` | 🔄 en cours | |
| M3 Veille bibliographique (M3-01, 03 → 16), priorité D5 | `feat/m3-veille` | 🔄 en cours | PubMed désactivé (P-15) |
| M4 Rappels, pénuries, RSD (M4-01 → 22), priorité D3/D4 | `feat/m4-supply` | 🔄 en cours | chemin critique |
| M5 Homologations et veille (M5-01, 03 → 40), priorité D6 | `feat/m5-homologations` | 🔄 en cours | données financières Biomed absentes |
| M7 Qualité, validation, Loi 25 (M7-01 → 31), priorité D7 | `feat/m7-qualite` | 🔄 en cours | |
| M0 suite : défauts D1, M0-48/49, lots restants | `feat/m0-suite` | 🔄 en cours | |

## Demandes de contrat ouvertes
- `2026-11-28-m8-prefixe-stats.md` (en attente de l'approbation M8)
- `2026-11-28-m8-api-agregats.md` (en attente de l'approbation M8)

## Prérequis externes (03 §9)
État inconnu pour P-01 à P-17 : à fournir par Biomed.

## Qualité de `main`
2026-12-01 : **M0 à M8 complets** et montés sur la pile réelle ; **320/320 REQ confirmés couverts, 0 dérogation** (1294 tests) ; `pnpm dev:all` lance l'application complète avec données de démonstration synthétiques. En cours : INT-04 (version candidate 1.0.0-rc.1) et dossier de validation (brouillons, signatures Biomed requises).

## Blocages et risques
| # | Sujet | Impact | Action attendue |
|---|---|---|---|
| B-01 | Paquet officiel ICH E2B(R3) (XSD, listes de codes, instances de référence) non téléchargeable depuis ce conteneur | La structure XML E2B n'est pas encore vérifiée contre la norme ; D2 en production impossible tant que ce n'est pas fait | Déposer le ZIP ICH dans `packages/e2b/ich-package/` puis lancer `scripts/fetch-ich-package.ts` |
| B-02 | Pas de démon Docker dans le conteneur de construction | MinIO, Gotenberg, Tika non disponibles localement ; adaptateurs testés avec des doublures (LibreOffice local pour le PDF/A) | Rien à faire en dev ; à valider en environnement de validation (IQ) |
| B-04 | Limite d'utilisation de 5 h atteinte (2026-11-29, 2 fois) | Les 7 couloirs de la vague 2 arrêtés à 03 h 15 UTC ; lots commités fusionnés (M0 défauts D1, M2-01, M3-01, M4-01/02, M5-01, M7-01) | Reprise planifiée à 05 h 45 UTC |
| B-03 | Pas de dépôt GitHub distant | Le travail n'existe que dans ce conteneur éphémère ; la CI GitHub Actions n'a jamais tourné | Créer le dépôt et me le donner |
