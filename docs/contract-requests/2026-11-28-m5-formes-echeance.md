# Demande de contrat — M5 — Formes d'échéance et classe de conservation

- **Demandeur** : M5 (lot M5-02), 2026-11-28.
- **Besoin** : déclarer toutes les règles actives de M5 (04 §2) sans inventer de valeur.

## 1. `M5_RSD_IMPORT_PERMIT_EXPIRY` — bloquant pour la règle

- Registre : jour 0 = `expiresAt` du permis ; « échéance = jour 0 » ; forme `calendar_days`.
- Problème : `calendar_days` exige `days` > 0 (`deadlineComputationSchema`) ; `days: 1` placerait l'échéance **après** l'expiration (non prudent).
- **Proposé** (au choix de M0) : (a) accepter `days: 0` pour `calendar_days` (échéance = 23:59:59 HE du jour 0) ; ou (b) corriger le registre en `offset_before` avec `amount: 0` (même effet) ; ou (c) en `explicit` (`dueAt` = expiration).
- **En attendant** : la règle n'est pas déclarée au manifeste ; elle figure dans `M5_PENDING_RULES` (`packages/contracts/src/deadlines/m5.ts`). Le test des outils (`tools/contracts/test/manifests.test.ts`) l'exclut explicitement de la vérification « toutes les règles datées ».

## 2. Délais selon la gravité — `M5_REGCHANGE_ASSESS`, `M5_ALERT_TRIAGE`

- Registre : `critical` 2 ; `high` 5 ; `medium` 15 (évaluation) et `critical` 1 ; `high` 5 ; autres 10 (tri).
- Déclaré : la valeur la plus courte (2 j et 1 j), prudente ; variantes dans `M5_RULE_VARIANTS`. Même besoin que `2026-11-28-m2-variantes-echeance.md` (variantes déclarées au contrat, choisies à la planification).

## 3. Classe de conservation des enregistrements de M5

- Aucune classe `M5_*` n'est inscrite au registre 04 §2, alors que `EntityTypeDef.retentionClass` est obligatoire. Les types d'entités de M5 ne sont donc pas déclarés au manifeste contractuel (comme M4 et M6) ; les chemins PII sont exportés à part (`M5_PII_PATHS`).
- **Proposé** : que M0 (ou M7, propriétaire des PNF) inscrive la classe applicable aux dossiers d'homologation et à la veille (durée et déclencheur à fixer ; aucune valeur proposée ici).

- **Modules impactés** : M0 (schéma des formes, registre), M5 (M5-07, M5-26), M2 (variantes).
- **Décision M0** : _à trancher._
