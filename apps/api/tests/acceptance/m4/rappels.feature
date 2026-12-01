# language: fr
# Scénarios de la spec M4 §13 (rappels) et du jalon D3 ; exécutables : rappels.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Rappels de drogues

  @REQ-M4-001 @REQ-M4-006
  Scénario: Échéance de 24 h à la décision de rappel
    Étant donné une ERS signée le "2027-03-10T14:05:00-05:00" avec la décision "rappel" et la classe "II"
    Quand le rappel est créé
    Alors une échéance "M4_RECALL_HC_INITIAL_24H" existe avec due_at "2027-03-11T14:05:00-05:00"
    Et une échéance "M4_RECALL_HC_STRATEGY_72H" existe avec due_at "2027-03-13T14:05:00-05:00"

  @REQ-M4-002
  Scénario: Lancement bloqué sans copie des communications à Santé Canada
    Étant donné un rappel "hc_notified" dont la lettre de rappel n'a pas été transmise à SC
    Quand l'utilisateur "qa" lance le rappel
    Alors la réponse est 409 "M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY"
    Et le statut reste "hc_notified"

  @REQ-M4-007
  Scénario: Avis aux clients d'un rappel de type I dans les 24 h suivant l'avis à SC
    Étant donné un rappel de classe "I" dont le FRM-0356 initial a été envoyé le "2027-03-10T16:00:00-05:00"
    Alors une échéance "M4_RECALL_CUSTOMER_NOTICE_T1_24H" a due_at "2027-03-11T16:00:00-05:00"
    Et elle n'est respectée que lorsque tous les destinataires ont notified_at renseigné

  @REQ-M4-001 @REQ-M4-003 @REQ-M4-006 @REQ-M4-008
  Scénario: Rapports à Santé Canada par M6 en mode paquet ; échéances respectées à l'instant prouvé
    Étant donné un rappel de classe "I" décidé
    Quand le FRM-0356 initial, la stratégie et la copie des communications FR et EN sont demandés à M6
    Alors chaque demande vise "HC_ROEB" par courriel, en mode paquet, avec l'échéance correspondante
    Et l'envoi consigné par M6 marque "M4_RECALL_HC_INITIAL_24H" et "M4_RECALL_HC_STRATEGY_72H" respectées
    Et le rappel passe à "hc_notified" puis à "ready_to_launch"

  @REQ-M4-013
  Scénario: Rappel simulé annuel
    Étant donné un rappel simulé consigné le "2027-01-15"
    Alors l'échéance "M4_RECALL_MOCK_ANNUAL" du suivant est le "2028-01-15" à 23 h 59, heure de l'Est
