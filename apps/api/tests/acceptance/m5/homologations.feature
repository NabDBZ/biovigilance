# language: fr
# Spec M5 §13 — scénarios du jalon D6 (homologations, jalons, VAN, rapport mensuel).
# Données synthétiques. « Reproduction des valeurs de contrôle » : paramètres et revenus de
# référence publiés au §3.6 de la spec ; les autres valeurs de model_d.json (oxycodone,
# sémaglutide, leviers) restent à importer avec le fichier de Biomed.
Fonctionnalité: Homologations, jalons, VAN et rapport mensuel du module M5

  @REQ-M5-027
  Scénario: Conversion des mois du plan de référence en dates
    Soit le fichier timeline.json importé avec le jour 0 au 2026-12-01
    Quand je consulte le jalon B15 du scénario B
    Alors sa date de fin de référence est le 2028-12-15
    Et le jalon B06 a une date de fin de référence au 2028-03-31

  @REQ-M5-001
  Scénario: Dépôt bloqué sans lettre d'autorisation du concédant
    Soit une autorisation « admin_submission_loa » pour Bio-Méthylphénidate ER 36 mg à l'état « in_preparation »
    Et la fiche concédant liée est à l'étape « negotiation »
    Quand un utilisateur « regulatory_affairs » tente la transition « submit »
    Alors la transition est refusée avec le code « M5_LOA_REQUIRED »
    Et un événement d'audit « transition_denied » est enregistré

  @REQ-M5-004 @REQ-M5-005
  Scénario: Frais attendu avec réduction PME et crédit de 25 %
    Soit le statut de petite entreprise valide au 2027-05-03
    Et une présentation administrative déposée le 2027-05-03 et accusée le 2027-05-05
    Quand aucune décision n'est enregistrée au 2027-06-20
    Alors une alerte « standard_exceeded » est créée pour la norme HC_ADMIN_45
    Et le frais attendu est de 393,38 $ (1 049 $ × 0,5 × 0,75)

  @REQ-M5-005
  Scénario: Statut PME expiré au moment du dépôt
    Soit le statut de petite entreprise expiré la veille
    Quand je tente de déposer une présentation avec la réduction PME
    Alors le dépôt est refusé tant que la réduction n'est pas retirée ou le statut renouvelé

  @REQ-M5-007
  Scénario: Échéance de déclaration de mise en marché
    Soit le DIN Bio- d'une teneur à l'état « assigned »
    Quand la 1re vente est enregistrée le 2028-06-10
    Alors une échéance « M5_MARKET_NOTIFICATION_30D » est créée pour le 2028-07-10
    Et des rappels sont planifiés à J-10, J-5, J-2 et J0

  @REQ-M5-027
  Scénario: Glissement d'un jalon et recalcul de la VAN
    Soit la référence de VAN « model_d » de base (configuration synthétique de démonstration)
    Quand la prévision du jalon D15 passe de fin mai 2028 à fin novembre 2028
    Alors le lancement des produits TDAH passe du mois 18 au mois 24
    Et une nouvelle exécution M5NpvRun est enregistrée avec un écart négatif
    Et une alerte « npv_delta » est créée

  @REQ-M5-027
  Scénario: Reproduction des valeurs de contrôle du modèle
    Quand le moteur de VAN s'exécute avec les paramètres de model_d.py
    Alors la VAN de base vaut 22,9, la récupération 2030 et la VAN prudente −1,2, à ± 0,05 près
    Et la VAN avec tous les lancements retardés de 6 mois vaut 19,4

  @REQ-M5-027
  Scénario: Import initial idempotent
    Soit les fichiers de la liste du §5.4 importés une première fois
    Quand je relance l'import avec les mêmes fichiers et la même version de mappage
    Alors aucune entité n'est créée
    Et le rapport d'import indique 0 création et 0 anomalie nouvelle

  @REQ-M5-013
  Scénario: Renouvellement de la licence RSD
    Soit une licence RSD délivrée le 2028-03-31 qui expire le 2031-03-31
    Alors une tâche de préparation s'ouvre le 2030-10-02
    Et l'échéance « M5_RSD_RENEWAL_PREP » tombe le 2030-12-01

  @REQ-M5-024
  Scénario: Rapport mensuel signé et attribution LGO
    Soit le rapport de la période 2027-03 généré et rédigé
    Quand il est signé « approved »
    Alors le PDF/A contient la mention « Contient de l'information visée par la Licence du gouvernement ouvert – Canada »
    Et la version signée est immuable

  @REQ-M5-028
  Scénario: Double vérification du référentiel des frais
    Soit une version « proposed » du frais HC_FEE_ADMIN_SUB
    Alors elle n'est pas utilisée dans les calculs tant qu'une 2e personne ne l'a pas vérifiée
    Et son auteur ne peut pas la vérifier

  @REQ-M5-027
  Scénario: Le rôle executive_reader lit sans écrire (CR-M5-03)
    Soit un utilisateur « executive_reader »
    Alors il lit le tableau de bord et les rapports approuvés
    Et il ne peut ni modifier un jalon, ni recalculer la VAN, ni lire un rapport non approuvé
