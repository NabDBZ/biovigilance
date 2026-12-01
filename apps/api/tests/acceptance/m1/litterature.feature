# language: fr
@M1 @M1-38
Fonctionnalité: Création d'un cas depuis la littérature (REQ-M1-010)

  @REQ-M1-010
  Scénario: Rejouer l'appel de M3 ne crée pas de doublon
    Étant donné un résultat de recherche M3 avec descripteurs structurés
    Quand M3 appelle deux fois POST /cases/from-literature
    Alors un seul cas existe, avec le jour 0 imposé et la référence de l'article

  @REQ-M1-010
  Scénario: Sans descripteurs, le cas reste en validité en attente et une tâche est créée
    Étant donné un résultat de recherche M3 sans descripteurs
    Quand M3 appelle POST /cases/from-literature
    Alors le statut est validity_pending, aucun cas n'est créé et l'intake attend sa revue
