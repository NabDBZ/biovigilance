# language: fr
@M1 @M1-33
Fonctionnalité: Substances désignées et qualité : alertes à M4 (REQ-M1-041, REQ-M1-024)

  @REQ-M1-041 @REQ-M1-024
  Scénario: Mention de détournement dans un cas d'opioïde
    Étant donné un cas "Bio-Hydromorphone inj." où le déclarant mentionne un vol de fioles à l'hôpital
    Quand le spécialiste ajoute l'indicateur "diversion"
    Alors l'événement "icsr.case.special_situation_flagged" est publié sans PII, avec le lot
    Et "m4NotifiedAt" est renseigné
    Et le qp_rsd reçoit une notification

  @REQ-M1-041
  Scénario: Information sans effet indésirable signalée à M4
    Étant donné un intake reçu avec la situation "diversion"
    Quand il est classé "non_case_information"
    Alors l'événement est publié sans identifiant de cas

  @REQ-M1-041
  Scénario: Problème de qualité et notification de repli
    Étant donné un cas avec un lot et une présentation
    Quand le spécialiste ajoute l'indicateur "quality_defect"
    Alors "icsr.case.quality_issue_flagged" est publié et aucun doublon n'est émis au deuxième ajout
