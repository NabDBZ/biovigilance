# language: fr
# Spec M4 §13 et lot M4-11 (gabarits) ; exécutable : gabarits.acceptance.test.ts. Données synthétiques.
Fonctionnalité: Gabarits documentaires de M4

  @REQ-M4-070 @REQ-M4-048
  Scénario: Aucun PII dans la déclaration de perte ou de vol
    Étant donné un incident lié à une plainte contenant le nom d'un patient
    Quand le gabarit "m4.rsd_loss_theft_report" est rendu
    Alors le document ne contient aucun champ PII
    Et une valeur qui ressemble à une coordonnée personnelle est refusée

  @REQ-M4-001 @REQ-M4-006 @REQ-M4-011
  Scénario: FRM-0356 prérempli depuis le rappel, en français et en anglais (gabarit Biomed)
    Étant donné un rappel décidé sur le lot "L123"
    Quand le FRM-0356 est rendu en "fr" puis en "en"
    Alors il contient la classe, les dates, le lot, les quantités distribuées et exportées et le destinataire qoc-coq@hc-sc.gc.ca
