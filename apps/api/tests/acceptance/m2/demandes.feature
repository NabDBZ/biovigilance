# language: fr
# Scénarios de la spec M2 §13 (demandes de Santé Canada, lot M2-09) ; exécutés par
# demandes.acceptance.test.ts.
Fonctionnalité: Calendrier des RSA

  @REQ-M2-011
  Scénario: Avertissement pour un RSSP à moins de 30 jours
    Étant donné une demande "irsr_request" reçue le "2027-04-01" avec une échéance au "2027-04-20"
    Et l'indicateur "seriousImminentRisk" à faux
    Quand j'enregistre la demande
    Alors un avertissement indique que le délai est inférieur à 30 jours
    Et une tâche "répondre à la lettre (occasion d'être entendu)" est créée

  @REQ-M2-005
  Scénario: Demande sans date dans la lettre
    Étant donné une demande "asr_request" reçue le "2027-04-01" sans échéance dans la lettre
    Quand j'enregistre la demande
    Alors une échéance provisoire de 30 jours est planifiée
    Et une tâche "obtenir la date auprès de Santé Canada" est créée
