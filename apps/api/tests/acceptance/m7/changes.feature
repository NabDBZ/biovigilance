# language: fr
# Tests d'acceptation M7 (spec §13) — gestion des changements (lot M7-13).
# Exécutables : changes.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Gestion des changements

  @REQ-M7-015
  Scénario: L'analyse d'impact propose les REQ touchés
    Étant donné une demande de changement liée à une PR qui modifie "packages/deadlines/rules/m1"
    Quand l'analyse d'impact s'exécute
    Alors les REQ de M1 liés aux règles d'échéance sont listés
    Et les tests de régression correspondants sont proposés pour la revalidation

  @REQ-M7-015 @REQ-M7-025 @REQ-M7-005
  Scénario: Un changement qui touche la PV exige l'approbation de pv_head puis de l'AQ
    Étant donné une demande de changement qui touche des REQ de M1
    Quand le demandeur tente d'approuver sa propre demande
    Alors l'action est refusée avec "m7.errors.self_approval"
    Quand pv_head puis qa signent "approved"
    Alors la demande passe à "approved" et chaque transition est inscrite à la piste d'audit

  @REQ-M7-015
  Scénario: Un changement d'urgence exige une approbation rétrospective en 2 jours ouvrables
    Étant donné une demande de changement de catégorie "emergency"
    Quand admin_system la met en production en urgence
    Alors elle passe à "emergency_implemented" et l'échéance M7_EMERGENCY_CHANGE_RETRO est ouverte
    Quand l'AQ signe l'approbation rétrospective
    Alors l'échéance est respectée et la demande passe à "implemented"
