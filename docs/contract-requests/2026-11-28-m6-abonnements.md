# Demande de contrat — M6 — Abonnements de la colonne 4 du registre des événements

- **Demandeur** : M6 (lot M6-02), 2026-11-28.
- **Base** : 04 §3.2 règle 3 — le lot de contrats du consommateur ajoute l'abonnement annoncé par l'émetteur, ou le retire par demande de contrat.
- **Colonne 3 (déjà déclarés, conservés)** : `core.deadline.escalated` (`m6.cutoff_risk_on_escalation`), `core.deadline.reminder_sent` (`m6.cutoff_risk_on_reminder`), `validation.connector.qualified` (`m6.direct_mode_gate`).

## Abonnements ajoutés (colonne 4 → colonne 3)

| Événement | Consommateur | Effet dans M6 |
|---|---|---|
| `core.document_version.status_changed` | `m6.source_version_status` | Paquet non signé dont une version source devient obsolète ou remplacée : constat bloquant `BV-SRC-01`, retour à `draft` |
| `core.signature.applied` | `m6.e2b_submitted_signature` | Signature `submitted` d'un message E2B dans M1 rattachée à la `Submission` (INT-04) |
| `homologation.authorization.status_changed` | `m6.dossier_authorization_status` | Autorisation annulée ou suspendue : alerte sur les transmissions en file du dossier rattaché |
| `regwatch.regchange.assessed` | `m6.regchange_validation_rules` | Changement qui touche `m6` : tâche de revue des catalogues de règles et des modèles REP |

À reporter dans M6 §8 (« Consommés ») et dans 04 §3.3 (M6 passe de la colonne 4 à la colonne 3).

## Retraits demandés (M6 retiré de la colonne 4)

| Événement | Motif |
|---|---|
| `homologation.authorization.created`, `.issued`, `.updated` | M6 lit les autorisations par l'API de M5 au besoin ; les présentations arrivent par `POST /submissions` (INT-02) |
| `regwatch.regchange.detected`, `.closed` | Seule l'évaluation (`assessed`) a un effet dans M6 |
| `supply.discontinuation.decided`, `.minister_notified`, `.posted` | Les avis de cessation sont transmis par `POST /submissions` (INT-02) ; aucun effet par événement |
| `supply.recall.decided` | FRM-0356 et stratégie transmis par `POST /submissions` (INT-02) |
| `supply.rsd_monthly_report.submitted` | Traçabilité seulement ; la transmission passe par `POST /submissions` |

- **Modules impactés** : M0 (registre 04 §3.3 et `gen:registry`), M4, M5 (colonne 4 de leurs événements).
- **Décision M0** : _à trancher._
