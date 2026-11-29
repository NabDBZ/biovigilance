# Demande de contrat — Montage de M1 et M6 dans l'API réelle (registre `apps/api/src/modules`)

- **Demandeur** : intégration D2 (M1-27, INT-02). **Impactés** : M0 (coquille API, travailleur),
  M1, M6, tous les modules métier.
- **Constat** : une `BusinessModuleFactory` reçoit `{config, env, db, redis, platformMounted}` et
  ne peut injecter que les jetons globaux de la coquille (`CORE_SERVICE_TOKENS.audit`, `events`,
  `settings`, `authz`, et les jetons `DOCUMENT_*`). M1 et M6 exigent en plus, sur les interfaces
  des contrats :

  | Service | État dans la coquille | Besoin |
  |---|---|---|
  | `EsignService` | `ESIGN_SERVICE` exporté par un module **non global** | jeton global `CORE_SERVICE_TOKENS.esign` |
  | `DeadlineService` | module des échéances non global | `CORE_SERVICE_TOKENS.deadlines` + vue `forModule(m)` |
  | `TaskService` | `TASK_SERVICE` non global | `CORE_SERVICE_TOKENS.tasks` global |
  | `PiiCrypto` | aucun fournisseur | `CORE_SERVICE_TOKENS.pii` (chiffrement d'enveloppe, portée = entité) |
  | `ObjectStore` | `FILES_OBJECT_STORE` | jeton global confirmé |
  | Exécuteur de transactions | jeton publié, sans fournisseur | `CORE_SERVICE_TOKENS.transactions` (Prisma `$transaction` → `ctx.tx`) |
  | `HolidayProvider` (M6) | `HOLIDAY_SERVICE` non global | jeton global |

  Proposition : un module « plateforme » global qui expose ces jetons dès que `platformMounted`
  est vrai ; la fabrique d'un module métier n'écrit alors que ses dépôts Prisma.

- **Abonnements** : les gestionnaires de M1 (`m1.transmission_sent`, `m1.e2b_ack_reconciliation`,
  `m1.transmission_failed_task`) et de M6 vivent dans `apps/api` ; le relais et le répartiteur de
  l'outbox tournent dans `apps/worker`, qui ne peut pas importer `apps/api`. Un second relais dans
  l'API perdrait des livraisons (le premier relais marque `publishedAt`). Options :
  1. le travailleur relaie vers un endpoint interne de l'API (`@RequireAccess('internal')`, jeton
     interne par `@biovigil/config`) : `POST /api/v1/internal/events/{consumer}` ;
  2. extraire les domaines dans des paquets (`packages/m1-domain`, …) importables par les deux.
  `handleM6Event` (M1) est déjà prêt pour l'option 1.
- **File de transmission M6** : `M6TransmissionQueue` (travailleur) attend un
  `M6TransmissionProcessor`, implémenté par `TransmissionService` dans l'API ; même choix (endpoint
  interne `POST /api/v1/internal/m6/transmissions/{id}/dispatch` + `GET …/dispatchable`, ou paquet).
- **Document de M6** : M6 lit le XML par `documents.getVersion(id).renditions[0]` ; un document M0
  créé par téléversement (`source.kind = upload`) n'a pas de rendu. Besoin : rendu `original` pour
  un document téléversé, ou `M6DocumentPort` lisant `sourceFileId`.
- **Espace de travail** : `tests/e2e-cross/*` n'est pas dans `pnpm-workspace.yaml` (fichier racine) :
  le scénario D2 exécutable reste dans `apps/api/tests/acceptance/m1/`.
- **Dépôts Prisma de M1** (`IcsrRepository` sur `icsr_*`, MedDRA sur `meddra_*`, messages sur
  `icsr_e2b_message` / `icsr_e2b_ack`) : à écrire dans le même lot que le montage (non livrés ici).
