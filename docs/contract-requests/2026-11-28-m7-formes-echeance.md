# Demande de contrat — M7 — Règles non représentables et classe de conservation

- **Demandeur** : M7 (lot M7-04), 2026-11-28.

## 1. `M7_NEW_HIRE_TRAINING` — bloquant pour la règle

- Registre : jour 0 = attribution d'un rôle ; délai « avant la première action dans la fonction (interne) » ; forme `calendar_days` ; rappels J+2, J+5.
- Problème : aucun nombre de jours au registre ni dans la spec ; une valeur serait inventée.
- **Proposé** : (a) en faire une **barrière** (comme `M7_RELEASE_GATE` : la permission `blocksFunction` de la matrice de formation est refusée tant que la formation n'est pas attestée, flag `m7.training.block_function`) ; ou (b) fixer un nombre de jours au registre (décision AQ, QO 4).
- **En attendant** : non déclarée ; `M7_PENDING_RULES` (`packages/contracts/src/deadlines/m7.ts`), exclue explicitement par `tools/contracts/test/manifests.test.ts`.

## 2. Variantes de délai

- `M7_CAPA_PLAN` (5 j si risque 1 GVP), `M7_PERIODIC_REVIEW`, `M7_AUDIT_TRAIL_REVIEW`, `M7_SUPPLIER_REVIEW` (par classe de risque) : même besoin que `2026-11-28-m2-variantes-echeance.md`. La règle `M7_CAPA_PLAN` porte 30 j (valeur par défaut) : **la variante de 5 j pour un risque 1 n'est pas prudente tant qu'elle n'est pas représentable** ; M7-07 devra planifier une tâche à 5 j en attendant.

## 3. Classe de conservation générale des enregistrements de qualité et de validation

- Seule `M7_INCIDENT_REGISTER_RETENTION` existe au registre ; QO 10 de la spec M7 (25 ans pour tout ce qui touche la PV) reste ouverte. Seul `m7_privacy_incident` est déclaré comme type d'entité ; les autres le seront avec la classe que M0 inscrira.

- **Modules impactés** : M0 (registre, moteur), M7 (M7-07, M7-10).
- **Décision M0** : _à trancher._
