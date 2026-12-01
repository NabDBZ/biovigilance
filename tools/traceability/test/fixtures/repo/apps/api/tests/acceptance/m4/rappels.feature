# language: fr
# Corpus OQ : scénarios Gherkin étiquetés (données synthétiques).
@REQ-M4-010
Fonctionnalité: Rappels

  @REQ-M4-011
  Scénario: Stratégie de rappel en 72 h
    Étant donné un rappel synthétique
    Alors la stratégie est due en 72 h

  # @REQ-M4-012 en commentaire : ne compte pas
  Scénario: Avis à Santé Canada en 24 h
    Alors l'avis est dû en 24 h

  @REQ-M4-020
  Plan du scénario: Pertes et vols
    Alors l'avis est dû
