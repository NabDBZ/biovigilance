# Pièces manquantes avant la mise en production (version 1.0.0-rc.1)

> Brouillon tenu par INT-04, 2026-12-01. **La barrière de mise en production reste fermée**
> (`release.go_live_allowed` = faux) tant que les pièces « bloquantes » ci-dessous ne sont pas
> levées, déposées et signées **dans BioVigil** par les personnes désignées. Aucune de ces pièces n'est
> produite, signée ni marquée approuvée par le code ou par un agent.

Sources : prérequis `docs/specs/03_plan_agents.md` §9 ; barrière `evaluateGoLive`
(`apps/api/src/m0-core/privacy/go-live.ts`, manifeste `docs/validation/m0-oq-evidence/dossier.json`) ;
barrière M7 `M7_EFVP_BEFORE_GO_LIVE` et `GET /api/v1/m7/releases/:id/gate`.

## 1. Prérequis externes P-01 à P-23

| # | Prérequis | Responsable Biomed | Bloquant | État au 2026-12-01 | Repli de développement |
|---|---|---|---|---|---|
| P-01 | Inscription CESG (compte ESG FDA, lettre de non-répudiation, certificat X.509 v3 AS2, envoi d'essai) | AR + TI | oui | non levé | simulateur AS2/CESG (`tools/m6-simulator`) |
| P-02 | REP : numéro de compagnie, lignes directrices, numéros de dossier | AR | oui (CESG) | non levé | données synthétiques |
| P-03 | Tests E2B avec Santé Canada (TPMO, profil, identifiants) | PV + TI | oui | non levé | simulateur CVP ; repli légal CIOMS I |
| P-04 | Licence MedDRA (MSSO) | PV | oui | non levé | fichiers fictifs, aucun code réel |
| P-05 | Microsoft Entra ID (application OIDC, MFA, `amr`/`acrs`, comptes de service, boîte Graph) | TI | oui | non levé | émetteur OIDC de développement |
| P-06 | Licence TipTap (extensions optionnelles) | Achats | non | extensions MIT seulement | extensions maison |
| P-07 | EFVP hébergement (région Canada Est) et ententes avec l'hébergeur | Resp. Loi 25 + TI | oui | EFVP en brouillon (point 3) | — |
| P-08 | EFVP Rusan Pharma (Inde) + avenant SDEA ; `DataTransferAuthorization` | Resp. Loi 25 + `pv_head` | oui (échanges Rusan) | non levé | `TransferGuard` refuse sans autorisation |
| P-09 | EFVP transit FDA ESG, Microsoft 365, fournisseur de télécopie | Resp. Loi 25 + TI | oui (canaux concernés) | non levé | canaux simulés |
| P-10 | Confirmation des services en Azure Canada Est (PostgreSQL, Redis, conteneurs, stockage immuable, HSM, sauvegardes) | TI | oui | non levé ; IQ d'infrastructure non exécutable | PostgreSQL, Redis locaux ; stockage WORM simulé |
| P-11 | BSC : comptes SSCP, adresses, modèle de rapport mensuel, signature électronique | RQ | oui (RSD) | non levé | paquet manuel simulé |
| P-12 | Compte « Pénuries de produits de santé Canada » et API | AR | oui (pénuries) | non levé | simulateur |
| P-13 | INESSS, RAMQ, APP | AR | non | non levé | repli manuel |
| P-14 | Formulaires officiels de Santé Canada (changement important, mesures étrangères, note RSA, CRPS, FRM-0356) | PV + AR | oui (gabarits officiels) | non levé | gabarits provisoires non officiels |
| P-15 | NCBI (clé API) ; Embase | PV | non | non levé | PubMed désactivé, repli manuel |
| P-16 | Désignations : responsable Loi 25, PSQ et suppléants, RQ/RQS, responsable PV et suppléant | Direction | oui | non levé ; `privacy.officer` sans valeur approuvée | page « Confidentialité » indique « non désigné » |
| P-17 | SOP Biomed fixant les délais internes | AQ | non | non levé | valeurs prudentes par défaut |
| P-18 | XSD ICH E2B(R3) officielles et fichiers de validation de Santé Canada (`HC_ICH_XSD_ENTRY`) | PV + TI | oui (E2B de production) | non levé | XSD de test du bac à sable |
| P-19 | Stockage objet réel : MinIO ou Azure Blob (immuabilité, chiffrement, rétention) | TI | oui | non levé | stockage WORM simulé (sans Docker) |
| P-20 | veraPDF (conformité PDF/A complète) | TI | oui (PDF/A) | non installé ; contrôle minimal seulement | LibreOffice et contrôle minimal |
| P-21 | Veille des autorités étrangères (M2 REQ-M2-022) : URL de flux à confirmer ; connecteurs RSS/API seulement pour les autorités qui en offrent. Le nombre d'autorités automatisables (9 sur 22 selon le mandat) n'est pas confirmé dans le dépôt | PV + AR | non | aucune URL paramétrée : revue manuelle des 22 | revue manuelle avec preuve |
| P-22 | Validation de M8 (statistiques) par Biomed (spécification v0.2 construite sur valeurs prudentes : seuil de petits nombres 5, indicateurs « non disponible ») | Direction + AQ | non | en attente de Biomed | valeurs prudentes de la v0.2 |
| P-23 | Démarches externes de M6 §11.1 (12 démarches : lignes directrices, numéro REP, dossiers, ESG/AS2, TPMO, BSC, pénuries, INESSS, télécopie, M365) | AR + TI + RQ | oui (soumission directe) | non entreprises ; `mode=direct` interdit sans inscription `production` | simulateurs, mode manuel |

## 2. Pièces de validation et de gouvernance

| Pièce | Fichier ou lieu | État | Signataire |
|---|---|---|---|
| Dossier de validation initial (M7-32) | `docs/validation/biovigil-v1/` | **brouillon** | AQ (`approved`), détenteur du système (`reviewed`) |
| Rapport de validation (VSR) | `docs/validation/biovigil-v1/vsr-brouillon.md` | **brouillon**, décision de mise en production vide | `reviewed` détenteur du système ; `approved` AQ |
| EFVP initiale (M7-33) | `docs/validation/privacy/efvp-biovigil-v1/` | **brouillon** | responsable de la protection des RP (`approved`) |
| Plan de validation M0 | `docs/validation/m0-oq-evidence/plan-de-validation.md` | rédigé, à approuver | AQ |
| Contrôles OQ M0 | `docs/validation/m0-oq-evidence/controles-oq.md` | rédigé | AQ |
| Calendrier d'évaluation périodique | `docs/validation/m0-oq-evidence/evaluation-periodique.md` | rédigé, fréquence à confirmer | AQ |
| Inventaire des PII et des flux | `docs/validation/m0-oq-evidence/inventaire-pii-flux.md` | rédigé | resp. Loi 25 |
| Ententes avec les tiers (hébergeur, sous-traitant PV) | `docs/validation/m0-oq-evidence/ententes-tiers.md` | **à signer** | Direction |
| Rapport de test de restauration (`TPL-CORE-RESTORE-TEST`) | généré par `runRestoreTest` | à générer en environnement de validation | TI, revu AQ |
| Inventaire du système signé (`/system/info`) | export à la mise en production | à générer | AQ |
| IQ en environnement de validation (région, TLS, chiffrement, sauvegardes, NTP, images) | `docs/validation/integration/iq/` | **non exécutable** hors Azure (voir `iq/README.md`) | TI, revu AQ |
| OQ en environnement de validation | protocoles `TPL-M7-PROTO` | exécutée en local seulement (suites automatisées) | AQ |
| PQ par les utilisateurs de Biomed (2 à 4 semaines) | à planifier | non commencée | utilisateurs désignés, AQ |
| Classe de conservation `PRIVACY_INCIDENT_REGISTER` | amorcée **non approuvée** | à approuver par signature | AQ |
| Valeurs prudentes à approuver (flags « jours ouvrables », délais internes, `privacy.officer`) | paramètres administrés | non approuvés | AQ, responsable désigné |
| Données financières de Biomed pour la VAN (M5) | — | absentes : moteur VAN « non validé » | Finance |
| Fréquence de revue de la piste d'audit (PI 041-1 §9.3) | VSR | à fixer | AQ |

## 3. Signatures requises

Toute signature se fait dans BioVigil (défi + jeton OIDC frais, MFA) ; aucune n'est apposée dans le dépôt.

1. Dossier de validation : `authored`, `reviewed`, `approved` (AQ).
2. VSR : `reviewed` (détenteur du système), `approved` (AQ) : publie `validation.release.approved`.
3. EFVP initiale : `approved` (responsable de la protection des RP).
4. Ententes d'hébergement et avenant SDEA : Direction et tiers.

## 4. État de la barrière

- `evaluateGoLive` sur `dossier.json` : `go_live_allowed` = **faux** (pièces `missing` ou `drafted`).
- `GET /api/v1/m7/releases/:id/gate` : refuse tant que le VSR n'est pas `approved`, que l'EFVP n'est pas
  approuvée et que des REQ confirmés ne sont pas couverts (aujourd'hui : 320/320 couverts).
- Aucune dérogation (`derogations.json` vide).
