# language: fr
# Scénarios de la spec M2 §13 (planificateur des RSA, lot M2-04) ; exécutés par
# planification.acceptance.test.ts.
Fonctionnalité: Calendrier des RSA

  @REQ-M2-009
  Scénario: Échéance de finalisation à 70 jours de la DLP
    Étant donné un RSA dont la DLP est le "2027-06-14"
    Quand les données sont gelées
    Alors une échéance "M2_HC_ASR_FINALIZE_70D" est créée pour le "2027-08-23"

Fonctionnalité: PGR et communications

  @REQ-M2-012
  Scénario: Conservation de 25 ans
    Étant donné un RSA créé le "2027-08-01"
    Alors "retentionUntil" vaut "2052-08-01"
    Et toute tentative de suppression physique échoue

  @REQ-M2-010
  Scénario: Produit dormant
    Étant donné un DIN passé au statut "dormant"
    Quand le calendrier est recalculé
    Alors les RSA suivants restent planifiés
