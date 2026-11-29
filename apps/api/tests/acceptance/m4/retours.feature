# language: fr
# Spec M4 §13 et lot M4-10 (retours, commandes écrites) ; exécutable : retours.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Retours et commandes écrites

  @REQ-M4-018
  Scénario: Un retour du marché est dirigé par défaut vers la destruction
    Étant donné un retour commercial reçu et mis en quarantaine
    Quand l'AQ ouvre la décision sans évaluation écrite
    Alors la seule disposition proposée est "destroy"

  @REQ-M4-059
  Scénario: Retour d'une pharmacie sans commande écrite de Biomed
    Étant donné un retour d'une substance désignée par une pharmacie
    Quand il est autorisé sans commande écrite signée
    Alors la réponse est 422 "M4_RETURN_MISSING_WRITTEN_ORDER"

  @REQ-M4-059 @REQ-M4-062 @REQ-M4-063 @REQ-M4-060 @REQ-M4-012
  Scénario: Retour RSD avec commande écrite, réception en présence du RQ, écart et quarantaine
    Étant donné une commande écrite signée par le RQ (art. 92(3))
    Quand le retour est autorisé, reçu en présence du RQ avec 2 unités de moins que déclaré
    Alors il est mis en quarantaine et un incident RSD est ouvert pour l'écart
    Et la décision de l'AQ, avec une évaluation écrite, peut le remettre en stock
