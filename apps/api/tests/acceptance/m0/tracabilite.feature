# language: fr
# Lot M0-55 : suite d'acceptation M0 ; exécutable : tracabilite.acceptance.test.ts.
Fonctionnalité: Traçabilité des exigences de M0

  @REQ-M0-002
  Scénario: Traçabilité des exigences
    Quand le script de traçabilité s'exécute en CI
    Alors chaque REQ-M0-NNN confirmé est référencé par au moins un scénario
    Et la CI échoue si un REQ n'est couvert par aucun test
