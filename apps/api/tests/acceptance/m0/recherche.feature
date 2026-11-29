# language: fr
Fonctionnalité: Recherche

  @REQ-M0-043
  Scénario: Recherche plein texte en français avec filtres
    Étant donné des documents indexés en français et en anglais sur 10 ans de données synthétiques
    Quand un utilisateur cherche "pharmacovigilance méthylphénidate" filtré par le DIN "99000001"
    Alors les résultats pertinents s'affichent en moins de 2 secondes, avec les extraits surlignés
    Et aucun résultat d'un document auquel il n'a pas accès n'apparaît

  @REQ-M0-043
  Scénario: Recherche sauvegardée partagée
    Étant donné une recherche sauvegardée et partagée par un utilisateur
    Quand un collègue liste les recherches sauvegardées
    Alors il voit la recherche partagée, mais ne peut pas la supprimer
