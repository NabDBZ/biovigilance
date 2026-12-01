# Demande de contrat — M4 — Abonnements et lectures de l'API

- **Demandeur** : M4 (lot M4-00), 2026-11-28.

## 1. Abonnements ajoutés (colonne 4 du registre 04 §3.3)

Conformément à 04 §3.2 (règle 3), M4-00 ajoute au manifeste les 14 abonnements annoncés par les émetteurs. Leur effet n'est pas décrit au §8 de M4 ; **proposé** pour la spec :

| Événement | Consommateur | Effet proposé |
|---|---|---|
| `core.document_version.status_changed` | `m4.document_status_sync` | Statut des gabarits et versions signées liés (FRM-0356, déclarations) |
| `core.person.regulatory_role_changed` | `m4.rsd_designation_sync` | Contrôle des désignations `qp`/`aqp` exigées pour signer (§4) |
| `core.referential.updated` | `m4.referential_sync` | Teneur et format du DIN (conversion en mg) |
| `core.signature.applied` | `m4.signature_applied` | Avancement des états signés (gel de liste, témoins) |
| `core.user.role_granted` / `_requested` / `_revoked` | `m4.role_change_watch` | Listes d'astreinte et responsables d'échéances |
| `homologation.authorization.issued` | `m4.authorization_issued_sync` | Nouvelle licence RSD d'installation |
| `regwatch.external_product.changed` | `m4.external_product_watch` | Surveillance des DIN (pénuries) |
| `regwatch.regchange.detected` / `assessed` / `closed` | `m4.regchange_watch` | Impact réglementaire sur M4 |
| `safety.risk_communication.disseminated` | `m4.risk_communication_watch` | Lien avec les communications de rappel |
| `safety.signal.decided` | `m4.signal_decision_watch` | Proposition d'ERS |

Si un effet n'est pas voulu, M4 retirera l'abonnement par demande de contrat (règle 3).

## 2. Écarts entre M4 §8 et le registre (le registre prime)

- M4 §8 liste « M0 (recherche, échéances, astreinte) » comme consommateur de `supply.*` : retiré par INT-11.
- `supply.import.batch_accepted`, `supply.destruction.recorded`, `supply.return.disposed` : M4 §8 cite M4 comme consommateur ; le registre interdit de consommer ses propres événements (`EVENT_CONSUMER_SELF`) : traitement interne, sans abonnement.
- `supply.recall.decided` : consommateurs M5 (déclaré), M2 et M6 (annoncés).

## 3. Endpoints de lecture absents du §7

Le §7 n'expose pas la lecture des agrégats suivants, nécessaire aux écrans E3 à E15 (M4-17 à M4-19) : `GET /complaints`, `/complaints/{id}`, `/hha/{id}`, `/shortages`, `/shortages/{id}`, `/discontinuations`, `/discontinuations/{id}`, `/authority-requests`, `/rsd/incidents`, `/rsd/incidents/{id}`, `/rsd/monthly-reports`, `/rsd/monthly-reports/{id}`, `/rsd/destructions/{id}`, `/returns`, `/returns/{id}`. Ainsi que l'approbation d'un seuil de perte par l'AQ (`POST /rsd/loss-thresholds/{id}/approve`, signature `approved`). Les schémas de vue existent déjà (`m4/api/schemas.ts`) ; **proposé** : ajout au §7 et au catalogue `M4_ROUTES` par les lots de domaine.

- **Modules impactés** : M4 (spec §7-8), M0 (revue CODEOWNERS).
- **Décision M0** : _à trancher._
