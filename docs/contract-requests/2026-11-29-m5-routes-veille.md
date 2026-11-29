# Demande de contrat — M5 : routes et actions de la veille

- **Date** : 2026-11-29
- **Demandeur** : M5, branche `feat/m5-suite`
- **Modules impactés** : M0 (contrats `audit`, `packages/contracts/src/m5`), M5

## 1. Route à ajouter à `M5_ROUTES`

| Méthode | Chemin | Permission | Motif |
|---|---|---|---|
| POST | `/regulatory-items/{id}/review/challenge` | `m5.regchange.review_critical` | Défi de signature `reviewed` (QA) de l'évaluation d'un impact `critical` ; instantané calculé côté serveur (même principe que `/baselines/{id}/freeze/challenge`) |

Le contrôleur est livré (hors catalogue). Corps : mêmes corrections que `/assess` (facultatives).

## 2. Action d'audit `view_sensitive`

Le §12 de la spec de M5 demande d'auditer la consultation des conditions financières des
concédants (`view_sensitive`). L'action n'existe pas dans `AUDIT_ACTIONS` : M5 consigne
`view_pii` avec `after.sensitive = 'financials'`. **Proposé** : ajouter `view_sensitive` au
catalogue des actions de M0 (sans exigence de motif).

## 3. Échéance de tri des alertes

`M5_ALERT_TRIAGE` est planifiée à la création de chaque alerte avec la valeur prudente (délai
`critical`, 1 jour) tant que la variante par gravité n'est pas représentable (`M5_RULE_VARIANTS`).
**Proposé** : permettre une variante de délai par `ScheduleInput` (ou trois codes de règle).

## 4. Tâches de la veille réglementaire

Un seul type de tâche (`m5.regchange_assess`) couvre aussi les tâches du plan (référentiel,
gabarit, SOP, module, commentaires), distinguées par `titleParams.kind`. La clôture vérifie les
tâches liées dans les files visibles de l'acteur (`TaskService.myQueue`), faute de
`TaskService.get`. **Proposé** : `TaskService.get(ctx, id)` (lecture seule).
