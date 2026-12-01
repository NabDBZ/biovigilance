# language: fr
@M1 @M1-35
Fonctionnalité: Recette et traçabilité de M1 (REQ-M1-001, REQ-M1-028, REQ-M1-042)

  @REQ-M1-001
  Scénario: Toute exigence confirmée de M1 est couverte par un test d'acceptation
    Étant donné les exigences REQ-M1 de la spec
    Quand les tests d'acceptation de M1 sont balayés
    Alors aucune exigence confirmée n'est sans test et chaque endpoint est gardé

  @REQ-M1-028
  Scénario: Non graves et graves prévus étrangers : conservés, pas déclarés en accéléré
    Étant donné un cas non grave canadien et un cas grave prévu étranger
    Quand la déclarabilité est évaluée
    Alors aucune déclaration accélérée à Santé Canada n'est exigée et les cas restent conservés pour le sommaire annuel

  @REQ-M1-042
  Scénario: ICH E2D(R1) est appliquée depuis le 12 janvier 2026
    Étant donné la base réglementaire de M1
    Quand elle est évaluée à une date postérieure
    Alors E2D(R1) est en vigueur et ses effets (amendement sans jour 0, annulation signée) sont testés
