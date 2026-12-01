# language: fr
@M1 @M1-34
Fonctionnalité: RBAC, démasquage et audit (REQ-M1-032, REQ-M1-034)

  @REQ-M1-032
  Scénario: Tout endpoint de M1 déclare son accès et suit le catalogue
    Étant donné les contrôleurs de M1
    Quand leurs métadonnées sont lues
    Alors aucun endpoint n'est sans accès et chaque route du catalogue exige la permission du catalogue

  @REQ-M1-032 @REQ-M1-034
  Scénario: La matrice des rôles respecte le §4
    Étant donné les permissions de M1 attribuées aux rôles
    Alors tout employé ne peut que soumettre le formulaire, seul pv_head approuve, soumet et annule
    Et l'auditeur en lecture seule n'écrit rien et le démasquage exige un motif

  @REQ-M1-032
  Scénario: Chaque écriture est auditée et aucune PII n'en sort
    Étant donné les écritures des lots M1 (annulation, doublon, suivi, échange, indicateur, export)
    Quand elles sont exécutées avec des données portant un canari PII
    Alors chaque écriture laisse une trace d'audit et le canari n'apparaît ni dans l'audit ni dans les événements
