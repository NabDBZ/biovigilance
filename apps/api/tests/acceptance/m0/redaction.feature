# language: fr
Fonctionnalité: Rédaction collaborative, commentaires et comparaison

  @REQ-M0-017 @REQ-M0-025
  Scénario: Suivi des modifications attribuable
    Étant donné deux rédacteurs qui éditent le même brouillon
    Quand chacun propose une modification en mode suivi
    Alors chaque suggestion indique son auteur et son horodatage
    Et la soumission en revue est bloquée tant qu'une suggestion n'est pas résolue

  @REQ-M0-025
  Scénario: Un commentaire non résolu bloque la revue
    Étant donné un brouillon avec un fil de commentaires ouvert
    Quand l'auteur soumet la version en revue
    Alors la soumission est refusée
    Quand le fil est résolu
    Alors la soumission est acceptée

  @REQ-M0-033
  Scénario: Comparaison de deux versions
    Étant donné deux versions d'une SOP
    Quand un lecteur les compare
    Alors les blocs ajoutés, supprimés et modifiés sont listés avec les champs fusionnés changés
