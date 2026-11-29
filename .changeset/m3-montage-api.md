---
'@biovigil/contracts': minor
---

[M3-MOUNT] Montage réel de M3 (demande `2026-11-29-m3-montage-api` §2 à §8, acceptée) : variantes déclarées d'une règle d'échéance (`DeadlineRuleDef.variants`, `ScheduleInput.variant`, `resolveRuleVariant`) et variantes `days_1` à `days_14` de `M3_LIT_SEARCH_CYCLE` (`m3SearchCycleVariant`) ; routes de défi de signature et de lecture de M3 ajoutées à `M3_ROUTES` (43 routes) ; `m3AttributionInputSchema` et champ facultatif `attribution` de `m3OutcomeProposalSchema` ; `m3OutcomeListQuerySchema` ; champ facultatif `brandUnidentified` de `literatureCaseCreateBodySchema` (M1) ; `SettingsService.value(key)` (paramètres non booléens, valeur prudente du manifeste à défaut).
