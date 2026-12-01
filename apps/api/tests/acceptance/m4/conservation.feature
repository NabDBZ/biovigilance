# language: fr
# REQ-M4-071 (conservation, aucune purge automatique) ; exécutable : conservation.acceptance.test.ts.
Fonctionnalité: Conservation des enregistrements de M4

  @REQ-M4-071
  Scénario: Tous les enregistrements de M4 portent la classe sans purge automatique
    Étant donné les types d'entités du manifeste de M4
    Alors chacun porte la classe "M4_SUPPLY_RETENTION_NO_PURGE", inscrite au registre 04
    Et aucune route de suppression ni de purge n'est servie par M4
