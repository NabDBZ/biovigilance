---
'@biovigil/contracts': minor
---

[M0-42] Référentiels : `m0Api.referentials` (`src/api/m0/referentials/**`) — `M0_REFERENTIAL_ROUTES` (10 endpoints hors catalogue : suppression logique, statut du DIN, désignations datées, ententes des partenaires, demandes de jours fériés et leur approbation, fin d'une autorisation de communication hors Québec), `DIN_STATUS_TRANSITIONS` et `isDinStatusTransitionAllowed` (graphe prudent, `cancelled` terminal), `DIN_REQUIRED_STATUSES`, `dinStatusChangeBodySchema`, `referentialListQuerySchema` (`includeDeleted`, `role` + `asOf`, `din`, `productId`, `organizationId`, `status`), `referentialDeleteBodySchema`, `designationBodySchema`, `designationEndBodySchema`, `designationParamsSchema`, `partnerAgreementBodySchema`, `partnerAgreementViewSchema`, `holidayChangesQuerySchema`, `transferAuthorizationEndBodySchema`. Ajout seulement ; `M0_ROUTES` inchangé (concaténation à faire par M0, demande `2026-11-28-m0-taches-referentiels-api`).
