# Changelog — @biovigil/deadlines

## Non publié — M0-59c Contrats 0.3.0 (2026-11-29)

- `resolveMetAt`, `earliestMetAt`, `lateMinutes`, `MET_AT_FUTURE_TOLERANCE_MS` (`compute/met-at.ts`, fonctions pures partagées avec le simulacre) : `markMet` refuse un `metAt` futur ou antérieur au jour 0 (`day0At`, sinon 00:00 HE ; pas de borne pour `offset_before`), retard calculé sur `metAt` (INT-03).
- `markMet` valide la preuve par `deadlineMetEvidenceSchema` du contrat ; `MarkMetEvidence` devient un alias de `DeadlineMetEvidence` (qui porte `metAt`).
- `PrismaDeadlineService` passe la suite de contrat `business` (`apps/api/test/deadlines-contract.test.ts`), dont `notAfter` et `metAt`.

## Non publié — INT-D1

- Filtres `rule`, `entityType` et `entityId` de `query` et de `GET /deadlines` (M0-35 : échéance
  `CORE_SIGNATURE_STEP` d'une étape de signature).
- `DEADLINE_ENTITY_TYPES` (`m0:deadline`, sans PII) pour le manifeste de M0 (API et travailleur).
- `DeadlinesHttpOptions.holidays` (défaut `true`) : `GET/POST /holidays` dans un contrôleur
  distinct (`DeadlineHolidaysController`), non monté par l'API, qui sert déjà les jours fériés par
  les référentiels (M0-42).

## 0.3.1 — M0-47 (2026-11-29)

- `DeadlineSchedulerRunner.start` attend que le consommateur BullMQ soit prêt ; erreurs de la file transmises à `onError`.

## 0.3.0 — M0-45 Service d'échéances (2026-11-29)

- `PrismaDeadlineService` (table `deadlines`) : `schedule` (règle du manifeste du module appelant seulement, `forModule(m)` ; règle inconnue `RULE_UNKNOWN` ; preuve du jour 0 obligatoire ; `dueAt` réservé à `explicit` ; idempotent sur règle + entité + jour 0 sous verrou consultatif), instantané figé `rule_snapshot` (définition, entrées, flags lus, plan des rappels et escalades) et `rule_version` ; `markMet` réservé au module propriétaire (INT-03), preuve admise par la règle, `metAt` (instant de la preuve, jamais futur) et `met_evidence`, `missed` conservé avec `met_at` et `late_by_minutes` (M0 §3.3) ; preuve `manual_with_document` : pièce + signature `approved` ; `waive` : `core.deadline.waive`, justification, signature `approved` du demandeur ; `restart` : `superseded` + enfant (`parent_deadline_id`, REQ-M0-064) ; `get`, `history`, `listForEntity`, `query` paginée ; `preview` (flags et jours fériés en base).
- Chaque écriture est auditée (`AuditService` du contrat ; testé avec le simulacre de `@biovigil/testing` en attendant M0-17) et publie `core.deadline.*` par l'outbox dans la transaction de l'appelant.
- `DeadlineRuleRegistry` : règles des manifestes, refus des codes hors registre 04 §2 ou non actifs, des modules incohérents et des doublons.
- `DeadlineScheduler.tick` : manquements (`missed`, `late_by_minutes`, `core.deadline.missed`), rappels du plan figé une seule fois (`deadline_reminders`, `core.deadline.reminder_sent`), escalades par niveau (`escalation_level`, paramètre `escalation.level3.recipients`, `core.deadline.escalated`) ; une transaction par échéance ; `DeadlineAlertDispatcher` (défaut : destinataires résolus sans envoi). `DeadlineSchedulerRunner` : tâche BullMQ répétée chaque minute.
- `PrismaRecipientResolver` (utilisateurs actifs, rôles en vigueur, astreinte), `PrismaSettingsReader` (flags absents = valeur prudente).
- `PrismaHolidayRepository` : fournisseur des jours fériés approuvés, liste, proposition par `ConfigChangeRequest` et application après approbation par une autre personne.
- Sous-chemin `@biovigil/deadlines/nest` : `DeadlinesHttpModule` (`/deadlines`, `/deadlines/{id}`, `/deadlines/{id}/waive`, `/deadline-rules`, `/deadline-rules/preview`, `/holidays`), à monter dans `apps/api` (M0-09).
- Tests contre PostgreSQL et Redis avec `FakeClock` ; seuils de couverture à 80 %.

## 0.2.0 — Formes des contrats 0.2.0 (M0-59b)

- `anchor.atLocalTime`, plafond `notAfter`, rappels `afterDay0` (`day0OffsetLabel`).
- `UNSUPPORTED_REGISTRY_RULES` vide (`M4_RSD_MONTH_END_COUNT` désormais représentable) ; `registryShapeSupport` reconnaît `action` ; option `unsupportedRules`.

## 0.1.1

### Patch Changes

- Updated dependencies [88c6768]
- Updated dependencies
- Updated dependencies [a46c421]
- Updated dependencies [0e12002]
- Updated dependencies [f44d2fb]
  - @biovigil/contracts@0.2.0

Versionnement sémantique ; propriété de M0.

## 0.1.0 — M0-06 Calcul pur des échéances (2026-11-28)

- `compute(rule, input, options?)` : calcul pur et déterministe conforme à `DeadlineComputationResult` (schéma strict du contrat) ; `computeDetailed` ajoute l'échéance brute, le début du délai, la forme effectivement comptée, le report, les destinataires des rappels et l'escalade ; `computeWithCalendar` reprend la signature exacte de `DeadlineService.compute` (aucun flag lu).
- Formes : `hours` (à la minute depuis `day0At`, temps absolu), `calendar_days` (23:59:59 HE, jour 0 non compté), `business_days` (jours civils tant que `deadlines.business_days.<RULE_CODE>` n'est pas approuvé ; sinon fins de semaine et jours fériés fournis exclus), `months` (dernier jour du mois si le quantième manque), `offset_before` (au moins N avant ; `dueAt = now` et escalade immédiate si déjà passée), `anchor` (`day_of_next_month`, `fixed_annual`), `explicit` (REQ-M0-064 à REQ-M0-066).
- Report au jour ouvrable suivant seulement si la règle déclare `extend_to_next_business_day` **et** si le flag `deadlines.holiday_extension.<RULE_CODE>` est approuvé ; formes en jours seulement.
- Rappels : J-5, J-2, J0 à 08:00 HE par défaut ; H-24, H-4 pour une règle de moins de 5 jours ; décalages en jours, heures ou minutes, fractions du délai (`atFraction`), listes d'astreinte (`oncall`) ; J0 jamais après l'échéance ; libellés idempotents (`J-5`, `H-4`, `50%`).
- Escalade par défaut (M0 §6.1) : niveau 1 à J-2, niveau 2 à l'échéance, niveau 3 à J+1 (paramètre `escalation.level3.recipients`).
- `InMemoryHolidayProvider` / `createHolidayProvider` : jours fériés `CA_FED`, `QC`, `ON` fournis en entrée (lignes `HolidayCalendarDay` approuvées seulement) ; aucun jour férié codé.
- Erreurs typées (`BiovigilError` code `VALIDATION`, sans PII) : `UnsupportedRuleShape`, `DeadlineComputationError` (`Day0AtRequired`, `DueAtRequired`, `HolidayCalendarRequired`, `InvalidDeadlineInput`).
- `UNSUPPORTED_REGISTRY_RULES` et `registryShapeSupport` : `M4_RSD_MONTH_END_COUNT` (« fin de mois », QO-86) refusée par le moteur.
- Fuseau America/Toronto par l'API `Intl` native (aucune dépendance) ; heures ambiguës : première occurrence ; heures inexistantes : avancées de la durée du saut.
- Horloges : `SystemClock`, `FakeClock` (`set`, `advance`).
- Tests : cas du §13 de M0 (24 juin, samedi, changement d'heure, 29 février), tests par propriétés `fast-check`, exécutés sous `TZ=Asia/Kolkata` ; seuils de couverture 90 % configurés.
