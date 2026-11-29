# language: fr
# Lot M4-06 (évaluation des risques pour la santé) ; exécutable : ers.acceptance.test.ts.
# Données 100 % synthétiques.
Fonctionnalité: Évaluation des risques pour la santé

  @REQ-M4-005
  Scénario: L'assistant propose la classe du rappel selon la probabilité et la gravité
    Étant donné une ERS de gravité "serious" et de probabilité "medium"
    Alors la classe proposée est "I"
    Et une gravité "moderate" donne la classe "II", une gravité "minor" de probabilité "low" la classe "III"

  @REQ-M4-011
  Scénario: Décision de rappel refusée si la nécessité médicale est incomplète
    Étant donné une ERS dont seules 5 rubriques de l'annexe A sont renseignées
    Quand le responsable AQ prépare la décision "recall"
    Alors la réponse est 400 "M4_MISSING_FIELD"

  @REQ-M4-005 @REQ-M4-008
  Scénario: Décision « pas de rappel » signée ; niveau détaillant exclu sans justification refusé
    Étant donné une ERS complète
    Quand le responsable AQ prépare un rappel limité aux grossistes sans justification écrite
    Alors la réponse est 400 "M4_MISSING_FIELD"
    Quand il signe la décision "no_recall"
    Alors l'ERS porte decidedAt à l'instant de la signature et "supply.hha.decided" est publié
