# language: fr
# Scénarios de la spec M2 §13 « Signaux » (lot M2-11) ; exécutés par signaux.acceptance.test.ts.
Fonctionnalité: Signaux

  @REQ-M2-015 @REQ-M2-016
  Scénario: Validation datée et signée avec justification
    Étant donné un signal "détecté" sur la substance "tapentadol"
    Quand un "medical_reviewer" le déclare "validé" sans justification
    Alors la réponse est "422 VALIDATION"
    Quand il le valide avec une justification et sa signature électronique
    Alors "validatedAt" et "validationSignatureId" sont renseignés
    Et un événement d'audit est enregistré

  @REQ-M2-019
  Scénario: Information obligatoire du concédant
    Étant donné un signal évalué sur un produit sous licence croisée
    Quand le pv_head enregistre la décision sans action "licensor_communication"
    Alors la décision est refusée

  @REQ-M2-014 @REQ-M2-018
  Scénario: Enjeu émergent validé sous 7 jours
    Étant donné un signal marqué « enjeu émergent » détecté le "2027-03-01"
    Alors l'échéance "M2_SIGNAL_VALIDATION" tombe le "2027-03-08"
