# language: fr
# Spec M4 §13 et lot M4-09 (efficacité, réconciliation, rapport final) ; exécutable :
# rappels-fin.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Fin d'un rappel

  @REQ-M4-009 @REQ-M4-010
  Scénario: Fin d'un rappel de type I refusée s'il reste des non-répondants
    Étant donné un rappel de classe "I" "in_progress" avec 1 destinataire sans accusé
    Quand le responsable AQ termine le rappel sans dérogation signée
    Alors la réponse est 409 "M4_TYPE1_NON_RESPONDERS"

  @REQ-M4-004
  Scénario: Rapport final 30 jours après la fin
    Étant donné un rappel terminé le "2027-04-30"
    Alors l'échéance "M4_RECALL_FINAL_REPORT_30D" est le "2027-05-30" à 23 h 59, heure de l'Est

  @REQ-M4-009 @REQ-M4-010 @REQ-M4-004
  Scénario: Vérification d'efficacité, réconciliation figée, rapport final transmis et clôture
    Étant donné un rappel de classe "II" en cours dont tous les destinataires ont accusé réception
    Quand une vérification d'efficacité est consignée et 300 unités sont déclarées retournées
    Alors la réconciliation du lot indique 652 distribuées, 300 retournées et 352 introuvables
    Quand le rapport final est transmis par M6
    Alors le rappel passe à "final_report_submitted", la réconciliation est figée, puis il est clos avec sa CAPA
