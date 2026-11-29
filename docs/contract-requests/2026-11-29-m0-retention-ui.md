# Demande de contrat — M0 : conservation, destruction et paquets (lots M0-28, M0-29)

**Module demandeur** : M0 (socle) · **Date** : 2026-11-29 · **Contrat** : `@biovigil/contracts` 0.3.x

## Endpoints ajoutés (servis par l'API ; `apps/api/src/m0-core/retention`, `RETENTION_EXTRA_ROUTES`)

| Méthode | Chemin | Accès | Sortie |
|---|---|---|---|
| GET | `/legal-holds` | `core.legal_hold.manage` | `LegalHoldView[]` |
| GET | `/retention/eligible` | `core.disposal.request` | documents admissibles (`id`, `number`, `title`, `retentionClass`, `retentionUntil`) |
| GET | `/retention-classes?format=json\|csv` | `core.document.read` | règles en vigueur (code, version, titre FR/EN, base légale, déclencheur, durée, action, approbation) ; CSV exportable (REQ-M0-054) |

À reprendre dans `packages/contracts/src/api/m0` (ex. `retention.ts`). Aucun changement incompatible.

## Précisions de comportement (valeurs prudentes)

- **Approbation d'une destruction** : signatures `approved` sur la cible `entity_snapshot`
  `m0/disposal_request/{id}` ; deux personnes distinctes, autres que le demandeur, dont au moins
  une de l'AQ (`qa`). Exécution : signature `approved` ou `witnessed` de l'exécutant sur la même
  cible. Proposition : ajouter au contrat la forme canonique de l'instantané signé
  (`{id, number, documentIds}`).
- **Garde d'immuabilité** : la migration `20261130010000_m0_29_disposal_purge` autorise
  l'effacement du **contenu** d'une version (et seulement lui) pendant l'exécution d'une demande
  approuvée qui vise le document (paramètre de transaction `biovigil.disposal_request_id`).
- **TransferGuard** : une organisation sans province est traitée comme hors Québec.
- **Certificat de destruction** : document `certificate` créé en brouillon, à faire signer par
  l'AQ dans le circuit documentaire ordinaire (le scénario §13 parle d'un certificat « signé »).
- **Versionnement des règles de conservation** (REQ-M0-054) : l'export existe ; la modification
  par demande de changement (`ConfigChangeRequest`, cible `retention_class`) n'est pas encore
  appliquée par `PrismaSettingsService` (`errors.settings.no_applier`) : à livrer.

## Modules impactés

M7 (registre des incidents, conservation), M4 et M6 (paquets vers partenaires).
