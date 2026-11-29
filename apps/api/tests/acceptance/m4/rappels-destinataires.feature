# language: fr
# Lot M4-08 (destinataires et communications) et jalon D3 ; exécutable :
# rappels-destinataires.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Destinataires et lancement d'un rappel

  @REQ-M4-014
  Scénario: Liste des destinataires complète depuis les ventes importées
    Étant donné des ventes importées du lot "L123" à 3 grossistes et 2 hôpitaux, dont 1 échantillon
    Quand la liste des destinataires est générée pour "L123" avec les échantillons
    Alors elle contient exactement 5 clients avec leurs quantités par lot
    Et sans les échantillons, elle en contient 4

  @REQ-M4-007
  Scénario: L'avis aux clients n'est respecté que lorsque tous les destinataires sont avisés
    Étant donné un rappel de classe "I" lancé avec 5 destinataires
    Quand 4 destinataires sont avisés
    Alors l'échéance "M4_RECALL_CUSTOMER_NOTICE_T1_24H" reste ouverte
    Quand le 5e est avisé
    Alors elle est respectée et chaque avis porte une échéance de relance "M4_RECALL_FOLLOWUP_NONRESPONDER"
    Et l'accusé par lien unique respecte la relance du destinataire

  @REQ-M4-001 @REQ-M4-002 @REQ-M4-003 @REQ-M4-006
  Scénario: Jalon D3 — rappel de type I : FRM-0356 en 24 h, stratégie en 72 h, lancement bloqué sans copie des communications
    Étant donné une ERS de type "I" signée le "2027-03-10T14:05:00-05:00"
    Quand le FRM-0356 initial est transmis par M6 en mode paquet le "2027-03-10T18:00:00-05:00"
    Et la stratégie est transmise le "2027-03-12T10:00:00-05:00"
    Alors les échéances de 24 h et de 72 h sont respectées à la minute près
    Et le lancement est refusé avec "M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY" tant que la copie des communications n'est pas transmise
    Quand la copie des lettres FR et EN est transmise et la liste des destinataires gelée
    Alors le rappel est lancé et l'événement "supply.recall.launched" est publié
