# language: fr
# Lot M4-22 : scénarios complémentaires (rappel ordonné, demande du ministre, perte en transit) ;
# exécutable : complements.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Compléments de couverture de M4

  @REQ-M4-015
  Scénario: Rappel ordonné par le ministre : avis écrit du début en 24 h
    Étant donné un rappel ordonné par le ministre, prêt au lancement
    Quand il est lancé
    Alors une échéance "M4_RECALL_ORDERED_START_24H" de 24 h est programmée depuis le lancement

  @REQ-M4-030
  Scénario: Demande de renseignements du ministre sur une pénurie (échéance fixée)
    Étant donné une demande C.01.014.93 reçue avec une échéance fixée par le ministre
    Alors l'échéance "M4_SHORTAGE_HC_INFO_REQUEST" porte la date fixée

  @REQ-M4-049
  Scénario: Perte en transit déclarée au ministre en 72 h
    Étant donné un incident en transit qualifié "transit_loss"
    Alors l'échéance "M4_RSD_LOSS_MINISTER_72H" est programmée à 72 h du jour 0
