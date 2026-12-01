# Demande de contrat — M2 — Échéance `explicit` modifiable

- **Demandeur** : M2 (lot M2-09), 2026-11-29.
- **Besoin** : une demande de Santé Canada reçue sans date reçoit une échéance **provisoire**
  (`m2.hc_request.provisional_days` = 30 j, forme `explicit`, §3.2 étape 2). Quand Santé Canada
  confirme la date, l'échéance doit prendre la date confirmée. `DeadlineService` ne permet pas de
  modifier `dueAt` : `restart` ne prend qu'un nouveau jour 0 (sans `dueAt`, inutilisable pour la
  forme `explicit`) et `schedule` est idempotent sur `(rule, entity, day0)`.
- **Contournement actuel (M2-09)** : une date confirmée **plus proche** est planifiée en plus avec
  le jour 0 = date de la lettre ; si le moteur rend l'échéance existante (même jour 0), une tâche
  critique porte la date confirmée. Une date **plus lointaine** laisse l'échéance provisoire (plus
  courte, prudente) ouverte : elle sera satisfaite par la même soumission.

## Proposé

`restart(ctx, id, newDay0, reason, opts?: { dueAt?: IsoInstant })` : pour une règle `explicit`,
l'enfant reçoit `dueAt` (audité avec le motif). Aucun nouveau code de règle.

- **Modules impactés** : M0 (`packages/deadlines`, contrat `DeadlineService`, simulacre), M2
  (M2-09), potentiellement M4, M5 et M6 (échéances fixées par une lettre puis modifiées).
- **Décision M0** : _à trancher._
