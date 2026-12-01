# Demande de contrat — M8 — API d'agrégats sans PII

- **Demandeur** : M8 (orchestrateur), 2026-11-28 — **en attente de l'approbation de la spec M8 par Biomed**.
- **Besoin** : M8 est en lecture seule et ne lit aucune base d'un autre module. Seul `GET /api/v1/m1/aggregate/cases` existe.
- **Proposé** (contrat commun : sans PII, `asOf` reproductible, comptes par dimensions déclarées, permission technique `stats.aggregate.read`) :
  - M0 : `/m0/aggregate/{deadlines,signatures,documents}`
  - M2 : `/m2/aggregate/{signals,foreign-actions,risk-communications,rmp-commitments,exposure}`
  - M3 : `/m3/aggregate/{runs,screening}`
  - M4 : `/m4/aggregate/{complaints,recalls,shortages,rsd-incidents,sales}`
  - M5 : `/m5/aggregate/{authorizations,milestones,fees,market}`
  - M6 : `/m6/aggregate/{submissions,acks}`
  - M7 : `/m7/aggregate/{sops,training,deviations,capa,validation,gui0063}`
- **Effort** : ≈ 0,5 j-a par module, lot ajouté au module source (propriétaire de l'endpoint).
- **Modules impactés** : M0, M2 à M7.
- **Décision M0** : **AM** (orchestrateur, 2026-11-29 ; DC-M8-02) — acceptée avec une permission technique **par module source** (`core.aggregate.read`, `m2.aggregate.read` … `m7.aggregate.read`, sur le modèle de `m1.aggregate.read`) au lieu de `stats.aggregate.read` ; contrat commun `aggregateQuerySchema` / `aggregateResponseSchema` dans `@biovigil/contracts/m8` ; endpoints ajoutés en lecture seule par les lots induits (M0, M2 à M7), sans changer la logique des modules.
