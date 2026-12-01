# language: fr
@M1 @M1-18
Fonctionnalité: Détection et décision des doublons (REQ-M1-016, REQ-M1-013)

  @REQ-M1-016
  Scénario: Précision et rappel mesurés sur 200 paires synthétiques
    Étant donné 100 paires de doublons perturbés et 100 paires de cas distincts, sans PII
    Quand le score est calculé avec le seuil de revue
    Alors la précision et le rappel sont d'au moins 90 %

  @REQ-M1-016 @REQ-M1-013
  Scénario: Un cas saisi deux fois pour le même patient est proposé en doublon
    Étant donné deux cas du même patient synthétique
    Quand le second est dépisté
    Alors un candidat est créé avec le score et les règles, sans PII

  @REQ-M1-013
  Scénario: Le numéro AER d'une réception désigne le cas déjà soumis
    Étant donné un cas portant le numéro AER "SYNTH-AER-1"
    Quand une réception citant ce numéro est dépistée
    Alors le cas est proposé avec la règle ID_AER

  @REQ-M1-016
  Scénario: La fusion exige deux personnes distinctes dont un médecin évaluateur
    Étant donné un candidat doublon en attente
    Quand une seule personne approuve, puis la même personne approuve de nouveau
    Alors la décision reste en attente et la seconde approbation est refusée
    Quand un médecin évaluateur approuve à son tour
    Alors la décision est enregistrée, la réception est rattachée au cas principal
