# Journal des modifications — M2 Rapports et signaux (`apps/api/src/m2-safety`)

## Non publié

### [M2-03] Référentiel et calendriers

- Socle du module : plateforme (`M2Platform`, UUID v7, erreurs `m2.errors.*`, audit, outbox,
  JSON canonique), dépôt `M2Store` (en mémoire et PostgreSQL générique piloté par le DMMF :
  dates civiles, horodatages, décimaux, JSON ; contraintes traduites), transactions Prisma,
  module Nest `M2SafetyModule`, fabrique `apps/api/src/modules/m2.ts` (services de M0 par
  `CORE_SERVICE_TOKENS`, service absent = erreur explicite à l'usage), banc d'essai et
  application HTTP de test.
- `ReferenceService` : IBD et preuve (création ou modification auditée), calendriers (contrôle
  `GAP_DETECTED` bloquant, remplacement du calendrier actif), aperçu des périodes
  (`computePeriods`, `findPeriodGaps`), approbation signée `approved` (pv_head) d'un instantané
  calculé côté serveur. Endpoints `/reference-dates/{substanceId}`, `/schedules`,
  `/schedules/{id}/periods`, `/schedules/{id}/sign-challenge`, `/schedules/{id}/approve`.
- Migration `20261129210000_m2_03_schedule_approval` (`approved_at`, `approved_signature_id`).
- Acceptation : `tests/acceptance/m2/calendrier.feature` (REQ-M2-001, 002, 015).
- Écarts : `productIds` du calendrier laissé vide (aucun port référentiel des présentations
  encore branché) ; « 422 VALIDATION » de la spec = `VALIDATION` (400) du socle.
