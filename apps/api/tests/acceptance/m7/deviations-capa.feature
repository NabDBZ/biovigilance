# language: fr
# Tests d'acceptation M7 (spec §13) — déviations et CAPA (lots M7-14, M7-15).
# Exécutables : deviations-capa.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Déviations et CAPA

  @REQ-M7-027
  Scénario: Une déviation planifiée exige une approbation préalable
    Étant donné une déviation planifiée au statut "opened" sans approbation
    Quand l'utilisateur tente de la marquer "appliquée"
    Alors l'action est refusée avec "m7.errors.planned_deviation_not_approved"
    Quand l'AQ l'approuve par une signature "approved"
    Alors elle peut être appliquée

  @REQ-M7-018 @REQ-M7-027
  Scénario: Un incident critique est enquêté, sa cause fondamentale alimente une CAPA
    Étant donné une déviation de source "system_incident" ouverte avec une échéance d'enquête de 30 jours
    Quand l'enquête conclut, signature à l'appui, à une cause fondamentale systémique
    Alors la déviation passe à "capa_required" et l'échéance d'enquête est respectée
    Et elle ne peut pas être close tant que sa CAPA n'est pas close

  @REQ-M7-018 @REQ-M7-030 @REQ-M7-032
  Scénario: Cycle d'une CAPA avec vérification de l'efficacité
    Étant donné une CAPA issue d'une observation de risque 1
    Alors l'échéance M7_CAPA_PLAN est d'au plus 5 jours
    Quand le plan est approuvé puis la CAPA mise en œuvre
    Alors l'échéance M7_CAPA_EFFECTIVENESS est ouverte à 90 jours
    Quand la vérification conclut à l'inefficacité
    Alors la CAPA est rouverte
    Quand elle est de nouveau mise en œuvre puis jugée efficace par l'AQ
    Alors elle est close et l'événement "quality.capa.closed" est publié
