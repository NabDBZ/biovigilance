# language: fr
# Tests d'acceptation M7 (spec §13) — revues techniques (lot M7-20).
# Exécutables : reviews.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Revues techniques d'exploitation

  @REQ-M7-012 @REQ-M7-021
  Scénario: Test de restauration trimestriel manqué
    Étant donné un dernier test de restauration il y a 93 jours
    Quand la règle M7_RESTORE_TEST s'exécute
    Alors admin_system et qa reçoivent une alerte
    Et l'indicateur « systèmes informatisés » du tableau GUI-0063 passe en alerte

  @REQ-M7-014
  Scénario: Rupture de la chaîne de hachage de la piste d'audit
    Étant donné une revue de piste d'audit sur M1
    Quand la vérification de la chaîne de hachage échoue
    Alors une déviation de source "system_incident" est ouverte
    Et une CAPA est requise

  @REQ-M7-016 @REQ-M7-017
  Scénario: Revue périodique d'un système et revue des accès
    Étant donné le système "BioVigil" de l'inventaire et des changements et déviations dans la période
    Quand l'AQ consigne la revue périodique "remains_validated"
    Alors les intrants agrégés de la période sont enregistrés et la prochaine revue est planifiée
    Quand admin_system consigne la revue des accès
    Alors l'échéance M7_ACCESS_REVIEW suivante est planifiée à 90 jours
