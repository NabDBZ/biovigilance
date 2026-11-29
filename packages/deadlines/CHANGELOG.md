# Changelog — @biovigil/deadlines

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
