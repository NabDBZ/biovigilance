# Demande de contrat — M2 — Variantes de délai d'une règle selon l'entité

- **Demandeur** : M2 (lot M2-02), 2026-11-28.
- **Besoin** : trois règles du registre 04 §2 ont une valeur qui dépend d'un attribut de l'entité planifiée. La forme de calcul d'une `DeadlineRuleDef` est fixe et `ScheduleInput` ne permet pas de la choisir (le `computationOverride` libre a été refusé, décision m1-contrats §4 AM).

| Règle | Attribut | Valeurs (registre et M2 §6) | Valeur déclarée en attendant |
|---|---|---|---|
| `M2_HC_ASR_FINALIZE_70D` | période > 12 mois | 70 j ; 90 j | 70 j (la plus courte, prudente) |
| `M2_SIGNAL_VALIDATION` | `emergingIssue` | 30 j ; 7 j | 30 j (valeur par défaut du registre) |
| `M2_SIGNAL_ASSESSMENT` | `priority` | `high` 30 j, `medium` 60 j, `low` 90 j | 30 j (la plus courte, prudente) |

Les variantes sont décrites dans `M2_RULE_VARIANTS` (`packages/contracts/src/deadlines/m2.ts`).

## Proposé

Ajouter à `DeadlineRuleDef` un champ facultatif `variants?: { key: string; computation: DeadlineComputation }[]` (même `kind` que la règle, contrôlé par `defineDeadlineRule`) et à `ScheduleInput` un champ `variant?: string` (audité à la planification). Aucun nouveau code de règle ; la valeur reste déclarée au contrat, pas libre.

## Point à trancher en priorité

`M2_SIGNAL_VALIDATION` pour un signal `emergingIssue` (7 j) : la valeur déclarée (30 j) **n'est pas la plus prudente** pour ce cas. Tant que la variante n'est pas représentable, M2-11 devra créer une tâche à 7 j en plus de l'échéance (ou planifier la règle en forme `explicit`, ce qui n'est pas permis : la forme est fixée au registre). Alternative : déclarer 7 j pour tous les signaux (prudent, mais 4 fois plus court que le délai interne courant).

- **Modules impactés** : M0 (moteur `packages/deadlines`, `DeadlineRuleDef`, `ScheduleInput`), M2 (M2-04, M2-11) ; potentiellement M5 (`M5_REGCHANGE_ASSESS`, `M5_ALERT_TRIAGE` : délai selon la gravité).
- **Décision M0** : _à trancher._
