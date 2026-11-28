# Phase 0 — Lecture et plan (livraison de l'orchestrateur)

> 2026-11-28. Aucune ligne de code écrite. En attente de validation avant la vague 0.

## a) Architecture en 15 lignes
1. Monodépôt pnpm + Turborepo : `apps/web` (Next.js App Router, next-intl, shadcn/ui), `apps/api` (NestJS, un module Nest par module BioVigil), `apps/worker` (BullMQ + Redis).
2. PostgreSQL 16 + Prisma multifichier : `core.prisma` appartient à M0 ; chaque module a ses fichiers `m<n>*` et ne référence le socle que par colonne `…_id` + clé étrangère SQL.
3. `packages/contracts` (Zod, OpenAPI, événements, règles d'échéance, registres) est le contrat unique, propriété de M0 et versionné en semver.
4. M0 fournit les services transverses : audit chaîné par hachage, esign (défi + jeton OIDC frais avec MFA), documents/TipTap/Hocuspocus, export DOCX/PDF-A (Gotenberg), deadlines, tasks, search (FTS FR/EN), notifications, i18n, sécurité des PII, TransferGuard.
5. Échéances : moteur pur `@biovigil/deadlines` (heures, jours civils, jours ouvrables comptés en civils sauf flag approuvé, mois, offset_before, anchor, explicit) ; les 158 règles sont au registre `04` §2.
6. Événements : bus avec outbox transactionnelle, `préfixe.entité.verbe_passé`, un préfixe par module, aucune PII ; 231 événements au registre `04` §3.
7. Échanges entre modules : soumission seulement par `POST /api/v1/m6/submissions` (INT-02) ; le module propriétaire marque son échéance `met` (INT-03) ; lectures par API publique, jamais par la base.
8. M1 : ICSR + `packages/e2b` (E2B R3/R2, XSD, ACK, CIOMS) ; M2 : RSA, signaux, PGR, mesures étrangères ; M3 : veille bibliographique.
9. M4 : plaintes, rappels, pénuries, RSD (pertes, vols, rapport mensuel, destructions) ; M5 : homologations, veille réglementaire et concurrentielle, VAN.
10. M6 : paquets et canaux (CESG AS2, CVP AS2, courriel, portails, télécopie), en mode « paquet à télécharger » seulement tant que la barrière M6 §11.1 n'est pas levée.
11. M7 : qualité (CAPA, déviations, formation), validation (IQ/OQ/PQ, matrice REQ générée en CI), inspection (GUI-0063), Loi 25 (EFVP, incidents), continuité.
12. Sécurité : OIDC Entra ID + MFA, RBAC à 11 rôles + ABAC sur les désignations réglementaires (`PersonRegulatoryRole`).
13. PII chiffrées par enveloppe, masquées par défaut, index aveugles HMAC, absentes des journaux et des événements.
14. Hébergement : Azure Canada Est (Québec) ; tout traitement hors Québec exige une EFVP + entente avant la production (barrière `M7_EFVP_BEFORE_GO_LIVE`).
15. Ajout M8 : module en lecture seule, agrégats sans PII consommés via les événements et des API d'agrégats, seuil de petits nombres paramétrable.

## b) Plan des vagues (03 §3, §6) et place de M8
**Vague 0** (moi, couloir A) : M0-01 → M0-02 → M0-03 (‖ M0-04, M0-10) → M0-59 = **C0** ; puis M0-05, M0-06, M0-09 → M0-07, M0-08 = **C1**. Pendant la vague 0, seuls les lots « P0 » démarrent : M1-05 à M1-12 (`packages/e2b`, dès M0-01), puis après C0 les lots de contrats des modules (M1-01, M2-02, M3-02, M4-00, M5-02, M6-02, M7-04) et les fondations (M2-01, M3-01, M4-01/02/11, M5-01, M6-01/09/13a/27, M7-01 à 03, 08, 30).

**Vague 1** : flux M0 A à G + domaines des modules sur simulacres ; INT-01 (harnais E2E). **Vague 2** : écrans, adaptateurs, INT-02 (D2) et INT-03 (D3–D5). **Vague 3** : acceptation, INT-04 (RC), M7-32/33 (VSR).

**Couloirs selon N** (charges de 03 §6, sans M8) :

| N | Couloirs | Durée simulée |
|---|---|---|
| 4 | A M0 + INT + M7 Loi 25 · B M1 + M3 + M6 E2B + M7 traçabilité · C M2 + M4 + M7 qualité · D M5 + M6 + M7 validation | ≈ 154 j ouvrés |
| **6 (recommandé)** | A M0 vague 0, flux A/B/G + M7 trac./valid. · B M0 flux C–F + M7 Loi 25 + INT + M6 E2B · C M1 + M7 qualité + M6 profil · D M2 + M3 + M7 qualité · E M4 + M6 paquets/canaux · F M5 + M6-20 à 29 | ≈ 104 j ouvrés |
| 8 | A M0 + INT · B M0 flux C–F + M7 Loi 25 · C M1 · D M2 + M3 · E M4 + connecteurs M5 · F M5 · G M6 · H M7 | ≈ 80 j ouvrés |

**M8** : je rédige la spec pendant la vague 0 (pas de code). Ses lots de contrats (API d'agrégats des modules) entrent en vague 1 ; ses écrans en vague 2, après les tableaux de bord des modules. Couloir proposé : D (N = 6) ou H (N = 8), ou un couloir supplémentaire. Charge à estimer dans la spec (mon ordre de grandeur, non vérifié : 20 à 30 j-a), ce qui ajoute environ 4 à 6 jours ouvrés à N = 6.

**Jalon ajouté** : D8 = premier tableau de bord M8 sur données synthétiques.

## c) Prérequis externes bloquants (03 §9)
- **Bloquants pour la production (13)** : P-01 CESG, P-02 REP, P-03 tests E2B/TPMO, P-04 MedDRA, P-05 Entra ID, P-07 EFVP hébergement, P-08 EFVP Rusan, P-09 EFVP FDA ESG/M365, P-10 services Azure Canada Est, P-11 BSC/SSCP, P-12 site des pénuries, P-14 formulaires de Santé Canada, P-16 désignations.
- **À trancher pendant la construction** : P-06 licence TipTap avant M0-31 (sinon extensions maison) ; P-17 SOP des délais internes (valeurs prudentes en attendant).
- **Bloquants pour démarrer ici (outillage)** : un dépôt GitHub distant (le conteneur est éphémère et le dépôt n'existe qu'en local), la CI (GitHub Actions), et la « documentation antérieure » de Biomed (les chemins `/home/claude/...` cités dans `CONTEXTE_BIOMED.md` ne sont pas dans ce conteneur).
- La construction avance sans eux, sur simulateurs, IdP simulé et fichiers MedDRA fictifs.

## d) Écarts constatés et questions
Voir le message de livraison. Résumé : nombre d'agents ; abonnement et région cloud ; état de P-01 à P-17 ; sens de « protocole » ; source des ventes (M4 §11.3 et non M5) ; études post-commercialisation et de bioéquivalence (absentes de M0 à M7) ; API d'agrégats manquantes dans M2 à M7 (seul `GET /api/v1/m1/aggregate/cases` existe) ; dépôt distant ; réviseurs humains.
