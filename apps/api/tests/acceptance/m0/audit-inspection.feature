# language: fr
Fonctionnalité: Piste d'audit et espace inspecteur

  @REQ-M0-023 @REQ-M0-047
  Scénario: Export de la piste d'audit pour un inspecteur
    Étant donné une session d'inspection ouverte pour un compte "read_only_auditor" valide 10 jours
    Quand l'inspecteur exporte l'historique d'un document
    Alors l'export présente, en ordre chronologique, chaque changement de façon lisible
    Et l'export est ajouté aux éléments remis de la session d'inspection

  @REQ-M0-024
  Scénario: Revue de la piste d'audit
    Étant donné des événements d'audit sur une période
    Quand l'AQ demande un échantillon de revue
    Alors un échantillon aléatoire reproductible et des filtres ciblés sont fournis
