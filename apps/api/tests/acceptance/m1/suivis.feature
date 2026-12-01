# language: fr
@M1 @M1-25
Fonctionnalité: Suivis (REQ-M1-014, REQ-M1-015, REQ-M1-027)

  @REQ-M1-014
  Scénario: Demande de suivi avec lettre FR/EN, priorité et échéance de la tentative
    Étant donné un cas grave et imprévu accepté par Santé Canada
    Quand le spécialiste planifie une demande de suivi par courriel en français
    Alors la lettre porte les questions choisies, sans PII, et la tentative 1 est due à J+3

  @REQ-M1-014
  Scénario: Relances à J+14 et J+28 puis décision d'arrêt justifiée
    Étant donné une première tentative sans réponse
    Quand les relances restent sans réponse
    Alors une tâche demande de décider de la suite et l'arrêt exige un motif

  @REQ-M1-014
  Scénario: Un cas non grave et prévu ne fait pas l'objet d'un suivi actif
    Étant donné un cas non grave et prévu
    Quand une demande de suivi est planifiée
    Alors elle est refusée

  @REQ-M1-014 @REQ-M1-015
  Scénario: Un renseignement reçu devient un suivi (nouveau jour 0) ou un amendement (aucun jour 0)
    Étant donné une demande de suivi envoyée
    Quand le renseignement important est reçu
    Alors une version followup est créée avec un nouveau jour 0

  @REQ-M1-027
  Scénario: Suivi d'un produit abandonné
    Étant donné un cas sur un produit dont la vente est arrêtée
    Quand la demande de suivi est planifiée
    Alors elle est acceptée comme pour tout autre cas
