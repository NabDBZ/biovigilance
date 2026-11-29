# language: fr
# Scénarios de la spec M2 §13 « Mesures prises à l'étranger » (lot M2-16) ; exécutés par
# mesures-etrangeres.acceptance.test.ts.
Fonctionnalité: Mesures prises à l'étranger

  @REQ-M2-021
  Scénario: Délai de 72 heures pendant le passage à l'heure d'été
    Étant donné une mesure FDA de partie A sur l'oxycodone connue le "2027-03-12T10:00:00-05:00"
    Quand la mesure est créée
    Alors l'échéance "M2_HC_FOREIGN_ACTION_72H" est le "2027-03-15T11:00:00-04:00"
    Et des rappels sont planifiés à H+24, H+48, H+60 et H+68

  @REQ-M2-020 @REQ-M2-023
  Scénario: Hors portée seulement avec motif et contre-signature
    Étant donné une mesure EMA qui vise un ingrédient actif différent
    Quand un "pv_specialist" la classe "out_of_scope" sans motif
    Alors la réponse est "422 VALIDATION"
    Quand il fournit le motif "different_active_ingredient" et une justification
    Alors le statut reste "triaged" jusqu'à la contre-signature d'un PSQ

  @REQ-M2-025
  Scénario: Avis transmis même sans décision de suivi
    Étant donné une mesure en portée à 66 heures de son heure 0 sans décision de suivi
    Quand le pv_head approuve l'avis avec "followUpDecisionPending" à vrai
    Alors l'avis contient la mention "décision à venir"
    Et après la soumission une échéance "M2_HC_FOREIGN_FOLLOWUP" est créée

  @REQ-M2-026
  Scénario: Avis combiné avec le changement important
    Étant donné une mesure en portée que le PSQ qualifie aussi de changement important
    Quand je génère l'avis avec "combineWithSigChange"
    Alors un seul document est produit
    Et les deux échéances sont satisfaites par la même soumission
