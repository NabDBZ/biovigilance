# language: fr
# Spec M4 §13 (incidents de substances désignées), lot M4-14 et jalon D4 ; exécutable :
# rsd-incidents.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Incidents de substances désignées

  @REQ-M4-040 @REQ-M4-041
  Scénario: Vol déclaré à la police en 24 h et au ministre en 72 h
    Étant donné un incident RSD avec knowledge_at "2027-03-05T22:30:00-05:00"
    Quand il est qualifié de "theft"
    Alors l'échéance "M4_RSD_THEFT_POLICE_24H" a due_at "2027-03-06T22:30:00-05:00"
    Et l'échéance "M4_RSD_THEFT_MINISTER_72H" a due_at "2027-03-08T22:30:00-05:00"

  @REQ-M4-042 @REQ-M4-047
  Scénario: Incident non qualifié traité prudemment
    Étant donné un écart d'inventaire créé sans qualification
    Alors les échéances "M4_RSD_THEFT_POLICE_24H" et "M4_RSD_LOSS_MINISTER_72H" sont programmées
    Et elles sont annulées avec justification si l'incident est qualifié "explained_loss" sous le seuil

  @REQ-M4-046
  Scénario: Perte qualifiée d'explicable au-delà du seuil refusée
    Étant donné un seuil de 0,5 % pour la réception du DIN "02XXXXXX"
    Quand une perte de 1,2 % est qualifiée de "explained_loss"
    Alors la réponse est 422 "M4_EXPLAINED_LOSS_OVER_THRESHOLD"
    Et sans seuil documenté (QO-64), toute perte qualifiée d'explicable est refusée

  @REQ-M4-040 @REQ-M4-043
  Scénario: Jour 0 à la découverte par le mandataire, jamais postérieur à la création
    Étant donné un mandataire qui a découvert le vol 3 heures avant que Biomed en soit avisée
    Alors le jour 0 est l'instant de la découverte par le mandataire (QO-34)
    Et un knowledge_at futur est refusé avec 400 "M4_KNOWLEDGE_AFTER_CREATION"

  @REQ-M4-040 @REQ-M4-041 @REQ-M4-048
  Scénario: Jalon D4 — vol de stupéfiant signalé dans un cas M1 : incident RSD, police 24 h, ministre 72 h (INT-05)
    Étant donné un cas M1 fictif qui signale le détournement de « Bio-Oxycodone », reçu le "2027-03-05T09:00:00-05:00"
    Quand M1 publie "icsr.case.special_situation_flagged"
    Alors un incident RSD "detected" de type "undetermined" est créé avec knowledge_at "2027-03-05T09:00:00-05:00"
    Et "supply.rsd_incident.detected" est publié, sans PII
    Et les échéances police 24 h et ministre 72 h courent dès la création
    Quand le qp_rsd le qualifie de vol, consigne le rapport de police puis la déclaration au portail SSCP
    Alors les échéances "M4_RSD_THEFT_POLICE_24H" et "M4_RSD_THEFT_MINISTER_72H" sont respectées
    Et l'alerte relivrée ne crée pas de second incident

  @REQ-M4-045 @REQ-M4-044
  Scénario: Transaction douteuse déclarée par M6 (mode paquet) à la conformité nationale
    Étant donné un incident qualifié "suspicious_transaction"
    Quand la déclaration est demandée à M6 par courriel
    Alors la demande vise "HC_OCS" avec l'échéance "M4_RSD_SUSPICIOUS_TX_72H", respectée à l'envoi consigné

  @REQ-M4-040
  Scénario: Alerte M1 hors de tout stock de Biomed (not_applicable)
    Étant donné un incident créé depuis une alerte M1 pour un vol chez un pharmacien
    Quand le qp_rsd le qualifie "not_applicable" avec une justification signée
    Alors l'incident est "not_applicable", le lien vers le cas M1 est conservé et ses échéances sont à déroger
