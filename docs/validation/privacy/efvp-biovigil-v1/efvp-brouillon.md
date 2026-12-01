# Évaluation des facteurs relatifs à la vie privée (EFVP) initiale de BioVigil v1 — BROUILLON

> **État : BROUILLON, NON APPROUVÉ (lot M7-33).** Rédigé par INT-04 (2026-12-01), gabarit
> `docs/validation/templates/TPL-M7-EFVP.fr.json` (signature requise : `approved` par le responsable de la
> protection des renseignements personnels, **non apposée**). Numéro BIO-EFVP à attribuer dans BioVigil.
> Ce brouillon ne tient pas lieu d'avis du responsable ni d'entente écrite. Les destinataires et régimes
> juridiques ci-dessous doivent être **confirmés** par le responsable et le conseiller juridique de Biomed.

Base : Loi sur la protection des renseignements personnels dans le secteur privé (Loi 25), art. 3.3 (EFVP
d'un projet de système d'information) et art. 17 (communication hors Québec : EFVP + entente écrite) ;
REQ-M7-036, REQ-M7-040, REQ-M0-055. Barrière : `M7_EFVP_BEFORE_GO_LIVE`.

## 1. Projet et renseignements (`m7.efvp.subjectRef`, `m7.efvp.dataCategories`)

Projet : mise en service de BioVigil v1 (pharmacovigilance et affaires réglementaires). Inventaire exhaustif
des champs PII par module : `docs/validation/m0-oq-evidence/inventaire-pii-flux.md` (généré par
`buildPiiInventory` à partir des manifestes).

| Catégorie | Exemples | Sensibilité | Protection en place |
|---|---|---|---|
| Renseignements de santé de patients (cas individuels, M1) | initiales, âge, sexe, antécédents, événements indésirables | élevée | chiffrement en enveloppe, masquage par défaut, démasquage audité (`view_pii`), exclus des journaux |
| Renseignements des déclarants (professionnels, patients) | nom, coordonnées | moyenne | idem ; index aveugles pour la recherche |
| Renseignements d'employés et d'utilisateurs | nom, courriel, rôles, journaux de connexion | moyenne | RBAC, journal `auth_events` sans PII superflue |
| Pièces jointes réglementaires | documents sources, communications | variable | stockage WORM chiffré, rétention par classe |

Finalité : exécuter les obligations de pharmacovigilance, de rappel et de déclaration (Règlement sur les
aliments et drogues, BPV). Minimisation : champs PII limités à ceux exigés par le format E2B et les
gabarits réglementaires. Durées : classes de conservation approuvées par l'AQ (la classe
`PRIVACY_INCIDENT_REGISTER` est amorcée **non approuvée**).

## 2. Destinations et régime juridique (`m7.efvp.destinations`, `m7.efvp.legalRegimeAssessment`)

| Flux (`PII_FLOWS`) | Destination | Hors Québec | Constat | Pièces requises avant la production | État |
|---|---|---|---|---|---|
| `hosting_quebec` | Azure Canada Est (Québec) | non | région principale ; services à confirmer (P-10) | entente écrite d'hébergement | non fournie |
| `backup_canada` | Sauvegarde Canada Centre (Toronto) | **oui** | réplication géo-redondante hors Québec | EFVP + entente écrite (P-07) | non fournies |
| `pv_subcontractor` | Rusan Pharma (Inde) | **oui** | traitement de cas par un sous-traitant ; régime juridique indien à évaluer | EFVP + avenant SDEA (P-08) ; passage par `TransferGuard` | non fournis |
| `authority_gateway` | Santé Canada, FDA ESG (États-Unis) | **oui** (FDA) | transit par la passerelle de la FDA | EFVP (P-09) ; `TransferGuard` | non fournie |
| Services Microsoft 365 / courriel, fournisseur de télécopie | à confirmer | à confirmer | usage non finalisé (courriel désactivé, QO-52) | EFVP (P-09) | non fournie |

Évaluation du régime juridique de destination (art. 17) : **à faire** par le responsable et le conseiller
juridique ; aucune conclusion n'est avancée ici. Valeur prudente en production : aucune communication hors
Québec sans `DataTransferAuthorization` (EFVP et entente écrite déposées).

## 3. Mesures de protection (état au 2026-12-01)

- Chiffrement au repos (enveloppe, KEK par coffre de clés) ; **le fournisseur de KEK du coffre de clés
  n'est pas livré** : services de plateforme non montés en production (écart connu).
- Masquage par défaut, démasquage audité, signaux de surveillance Loi 25 (démasquages et exports massifs,
  échecs de connexion, accès hors heures) vers le responsable (`core.security.privacy_incident_suspected`).
- Piste d'audit chaînée et vérifiée ; incident de confidentialité : tâche d'évaluation et délai interne
  de 72 h (M7).
- Durcissement HTTP (en-têtes, limites de débit, CSRF) : actif en production ; le jeton CSRF des sessions
  à témoin n'a pas encore de route d'émission côté contrat (suite).
- Résidence : `DATA_REGION`, contrôles IQ-06 et IQ-07 (à exécuter en environnement de validation).

## 4. Risques résiduels et plan d'action (proposés)

| # | Risque | Action | Responsable proposé |
|---|---|---|---|
| E1 | Communication à Rusan sans EFVP ni entente | bloquée par `TransferGuard` ; EFVP + avenant à produire | responsable Loi 25 + `pv_head` |
| E2 | Sauvegarde hors Québec | confirmer la région jumelée ou fournir EFVP + entente | TI |
| E3 | Transit FDA | EFVP dédiée | responsable Loi 25 |
| E4 | Coffre de clés non livré | livrer le fournisseur de KEK avant la production | TI |
| E5 | Responsable non désigné dans BioVigil (`privacy.officer`) | approuver le paramètre (P-16) | Direction |

## 5. Conclusion et avis du responsable (`m7.efvp.conclusion`)

**Vide : à rédiger par le responsable de la protection des renseignements personnels.** Décision :
_non rendue_. Signature `approved` : _non apposée_.
