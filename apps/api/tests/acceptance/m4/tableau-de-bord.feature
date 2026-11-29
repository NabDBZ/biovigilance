# language: fr
# Lot M4-20 (tableau de bord, file de travail) ; exécutable : tableau-de-bord.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Tableau de bord de conformité

  @REQ-M4-001 @REQ-M4-040
  Scénario: Chaque dossier affiche son état, son échéance à la minute, son responsable et sa prochaine action
    Étant donné un rappel de type I décidé et un incident RSD de vol
    Quand le qp_rsd consulte la file de travail
    Alors le rappel porte l'échéance de 24 h (règle en heures), le responsable "qa" et l'action "send_frm0356_initial"
    Et l'incident porte l'échéance de police de 24 h, le responsable "qp_rsd" et l'action "report_police"
    Et un spécialiste PV ne voit pas les incidents RSD
    Et le tableau de bord compte les échéances dues dans les 24 h
