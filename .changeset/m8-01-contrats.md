---
'@biovigil/contracts': minor
---

[M8-01] Contrats de M8 (statistiques), sous-chemin `@biovigil/contracts/m8` : code de module `m8`
(`MODULE_CODES`, motifs `m[0-8]`, `M[1-8]_`, permissions `m8.*`) ; préfixe `stats` et 7
événements `stats.*` (`M8_EVENTS`) ; règle `M8_EXEC_MONTHLY_REPORT` (7 jours civils) ; contrat
commun des API d'agrégats (`aggregateQuerySchema`, `aggregateResponseSchema`,
`AGGREGATE_ENDPOINTS`, `buildAggregateResponse`, `aggregateIssues`) ; expression machine
(`M8Expr`, `m8ExprSchema`, `M8Fact`) et catalogue KPI-M8-001 à 055 (`M8_METRIC_CATALOGUE`,
valeurs attendues du jeu fixe) ; DTO, routes (`M8_ROUTES`), permissions, flags prudents
(seuil 5, QO-M8-01 à 03) et manifeste (`M8_MANIFEST`, 58 abonnements). M7 s'abonne aux 7
événements `stats.*` (traçabilité).
