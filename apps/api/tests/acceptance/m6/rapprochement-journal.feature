# language: fr
# Tests d'acceptation M6 — rapprochement et journal (lot M6-21).
# Implémentation : apps/api/test/m6/m6-21-reconcile.test.ts, apps/worker/test/m6-reconcile.test.ts.
Fonctionnalité: Rapprochement quotidien et journal des transmissions

  @REQ-M6-008
  Scénario: Envoi manuel sans preuve
    Étant donné une transmission en "manual_pending" la veille
    Quand le rapprochement de 06 h HE s'exécute
    Alors une anomalie "missing_delivery_proof" et une tâche sont créées
    Et une seconde passe pour la même période ne crée rien

  @REQ-M6-008
  Scénario: Revue QA signée
    Quand "qa" signe la revue du rapport avec la signification "reviewed"
    Alors l'échéance "M6_RECONCILIATION_DAILY" est respectée et l'événement est publié

  @REQ-M6-036
  Scénario: Export du journal
    Quand un auditeur exporte le journal en CSV puis en PDF
    Alors chaque export est audité avec son SHA-256
