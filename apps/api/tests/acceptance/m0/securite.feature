# language: fr
# Lot M0-57 : durcissement de la sécurité ; exécutable : securite.acceptance.test.ts.
Fonctionnalité: Durcissement de la sécurité

  @REQ-M0-009
  Scénario: Tests d'autorisation négatifs automatisés
    Quand chaque endpoint protégé du catalogue M0 est appelé sans identité
    Alors la réponse est 401
    Et appelé par un compte sans la permission requise, la réponse est 403

  @REQ-M0-051
  Scénario: Incident technique transmis à la qualité
    Quand le rendu PDF/A échoue 3 fois de suite pour une même version
    Alors l'événement "core.system.incident_detected" est publié avec la gravité et l'identifiant de corrélation
    Et aucun détail PII ne figure dans l'événement

  Scénario: En-têtes, CSRF et limites de débit
    Quand une requête modificatrice à témoin de session arrive d'une origine inconnue ou sans jeton
    Alors elle est refusée avec 403
    Et au-delà du plafond, la réponse est 429 avec Retry-After
