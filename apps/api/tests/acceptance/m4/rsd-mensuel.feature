# language: fr
# Spec M4 §13 et lot M4-15 (inventaire physique, rapport mensuel) ; exécutable :
# rsd-mensuel.acceptance.test.ts. Données 100 % synthétiques.
Fonctionnalité: Rapport mensuel RSD

  @REQ-M4-050 @REQ-M4-051
  Scénario: Rapport mensuel « néant »
    Étant donné une installation sans aucun mouvement en "2027-02"
    Quand le rapport de "2027-02" est généré
    Alors il est marqué isNil et ne contient que la page couverture
    Et son échéance "M4_RSD_MONTHLY_REPORT_15D" est le "2027-03-15" à 23 h 59

  @REQ-M4-050 @REQ-M4-052
  Scénario: Rapport mensuel bloqué par un écart non rattaché
    Étant donné un inventaire physique signé qui diffère de 10 unités du théorique
    Quand le RQ demande la signature du rapport
    Alors la réponse est 409 "M4_MONTHLY_UNRECONCILED_VARIANCE"

  @REQ-M4-050 @REQ-M4-051 @REQ-M4-052
  Scénario: Écart rattaché à un incident, rapport en unités et en mg signé et transmis par M6
    Étant donné le même écart rattaché à un incident RSD
    Quand le RQ signe et transmet le rapport
    Alors l'envoi consigné par M6 le marque "submitted" et respecte l'échéance du 15
    Et le rapport contient des lignes en unités et en mg (QO-35)
