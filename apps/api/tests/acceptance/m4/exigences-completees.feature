# language: fr
# Lot M4-26 : les 4 exigences non couvertes (REQ-M4-026, 034, 035, 053) ;
# exécutable : exigences-completees.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Exigences complétées de M4

  @REQ-M4-026
  Scénario: Une pénurie issue d'une cessation suit le régime de la cessation
    Étant donné une décision de cesser la vente d'un DIN
    Quand une pénurie est confirmée pour ce DIN
    Alors elle est refusée avec "M4_SHORTAGE_IS_DISCONTINUATION"

  @REQ-M4-034
  Scénario: Avis du ministre consignés avec leurs effets, sans échéance
    Étant donné un avis de suspension des ententes d'approvisionnement préférentielles (art. 60.0.5)
    Quand il est consigné sans effets
    Alors il est refusé
    Quand il est consigné avec ses effets
    Alors aucune échéance n'est programmée et la fin de l'avis est conservée

  @REQ-M4-035
  Scénario: Avis à la RAMQ et aux clients pour une pénurie
    Étant donné une pénurie confirmée
    Quand les affaires réglementaires préparent l'avis aux parties prenantes
    Alors un avis à la RAMQ est demandé à M6 par courriel
    Et deux tâches d'avis (grossistes, CAG) sont créées, sans renvoi au rejeu

  @REQ-M4-053
  Scénario: Rapport final RSD à la fin de la licence
    Étant donné la licence RSD de l'installation qui expire sans renouvellement
    Alors l'échéance "M4_RSD_FINAL_REPORT_3M" est programmée à 3 mois
    Et le rapport final est refusé sans inventaire physique à cette date
