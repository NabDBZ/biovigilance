# Journal des modifications — M8 Statistiques (`apps/api/src/m8-stats`)

## Non publié — Montage de M8

- `modules/m8.ts` (une ligne dans `BUSINESS_MODULES`) : module Nest, contrôleurs `/api/v1/m8`
  (26 routes du catalogue `M8_ROUTES`, permission par route), API d'agrégats de M0, consommateurs
  de projection hébergés par l'API.
- Travailleur (`apps/worker/src/modules/m8.ts`, une ligne dans `WORKER_MODULES`) : lecture
  planifiée des agrégats et commande mensuelle du rapport.
- Amorçage `packages/db/seed/m8` : compte de service `svc_m8_stats`, nœud `M8-STATS`.

## Non publié — [M8-10] Rapport mensuel à la direction

- `exec-report/exec-report.service.ts` : génération (compte de service, `m8.job.run`) d'un
  instantané `exec_monthly` et du document M0 (plan `authored` RA → `reviewed` PV → `approved`
  QA), échéance `M8_EXEC_MONTHLY_REPORT` (jour 0 = 1er du mois suivant), signatures par esign,
  échéance marquée `met` à la signature finale, diffusion par rôle (sans courriel), lecture
  `executive_reader` limitée aux versions approuvées ; renvoi à M5 (QO-M8-03).
- Gabarits `TPL-M8-SNAPSHOT` et `TPL-M8-EXEC-MONTHLY` (FR/EN) sous
  `packages/documents/templates/m8/`.
- Permissions du compte de service M8 : ajout de `core.document.{create,read,edit}` et
  `core.deadline.read` (contrats `M8_SERVICE_PERMISSIONS`).

## Non publié — [M8-09] Instantanés signés

- `snapshots/snapshot.service.ts` : brouillon, gel côté serveur (valeurs, définitions approuvées
  seulement, filtres, seuil, `asOf`, empreinte SHA-256, numéro `BIO-STAT-AAAA-NNNNNN`), document
  M0, soumission, signature `approved` de la QA par `@biovigil/esign`, renvoi motivé,
  remplacement par la QA ; contenu figé immuable (service, dépôt, SQL), tentative de
  modification refusée (`LOCKED`) et auditée (REQ-M8-005, 003, 010).

## Non publié — [M8-08] Exports

- `exports/` : CSV (BOM, injection de formule neutralisée), XLSX produit localement (ZIP minimal),
  PDF/A par le service d'export de M0 ; mêmes valeurs que les écrans ; petits nombres toujours
  appliqués à l'audience externe ; création et téléchargement audités, événement
  `stats.export.generated`, fichier conservé et revérifié par son empreinte (REQ-M8-002, 010).

## Non publié — [M8-07] API de requêtes (services)

- `query/query.service.ts` : définitions publiées, séries d'un indicateur (filtres applicables ou
  ignorés, comparaison de périodes, `asOf` borné à maintenant, petits nombres selon le rôle),
  tableaux E1 à E3 (section « études post-commercialisation » non disponible, renvoi au rapport
  mensuel de M5), passage au détail = lien seulement (refusé à `executive_reader`).
- `definitions/definition.service.ts` : rédaction, soumission, approbation par signature de la QA,
  une seule version approuvée par code.
- `store/` : dépôt en mémoire et PostgreSQL ; `common/` : plateforme et documents M0.
- Les contrôleurs HTTP sont montés avec le module (`modules/m8.ts`).

## Non publié — [M8-06] Petits nombres

- `disclosure/small-cells.ts` : masquage primaire (1 à seuil − 1 : « < N », numérateur ou
  dénominateur pour les rapports et taux), masquage complémentaire des ventilations additives
  (jusqu'à stabilité), périmètre prudent (externe et comité toujours ; direction par défaut ;
  interne non), seuil invalide ramené à 5 (REQ-M8-002, QO-M8-01).

## Non publié — [M8-04] Projections par événements

- `projections/` : correspondance des 58 événements consommés → faits `ev.*` et états d'entités
  (sans PII : l'identité d'un apprenant ou d'un signataire n'est jamais reprise), projecteur
  idempotent et commutatif (rejeu complet = même état), reconstruction, stockage PostgreSQL et
  en mémoire, abonnements `m8.projection_*` (hébergés par l'API, décision 2026-11-29b).
- Écart : aucun état par assignation de formation (pseudonymisation refusée, REQ-M8-001).

## Non publié — [M8-AGG] API d'agrégats des modules sources

- Hôte commun `aggregate-host/` : lecteurs en lecture seule (sans PII, `asOf` reproductible) pour
  `/api/v1/m0/aggregate/{deadlines,signatures,documents}` et
  `/api/v1/m{2..7}/aggregate/...` (27 endpoints du contrat `AGGREGATE_ENDPOINTS`), sous la
  permission technique `<module>.aggregate.read`. Lecteurs dans `apps/api/src/m<n>-*/aggregate/`.
- Permissions `core.aggregate.read`, `m2..m7.aggregate.read` déclarées (sans rôle humain).

## Non publié — [M8-03] Moteur pur et catalogue

- `metrics/compute.ts` : `compute()` pur (somme, ouverts à la fin, médiane/maximum, rapport,
  ventilation, séries multiples, « à date », veille, exposition, non disponible).
- `metrics/definitions.ts` : empreinte canonique et vue publiée des définitions.
- Test sur le jeu fixe `fixture-kpi@1` : les 32 indicateurs donnent leur valeur attendue.
