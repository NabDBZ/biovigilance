# language: fr
# Tests d'acceptation M7 — inventaire, risques et tests manuels (lots M7-09, M7-12).
# Exécutables : systems-manual-tests.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Inventaire, évaluation des risques et tests manuels

  @REQ-M7-006 @REQ-M7-003 @REQ-M7-042
  Scénario: L'inventaire décrit chaque système et ses détenteurs
    Étant donné un système GAMP catégorie 5 à impact GxP qui traite des renseignements personnels
    Quand qa l'inscrit à l'inventaire avec deux détenteurs distincts
    Alors il est "not_validated" et l'événement "validation.system.updated" est publié
    Et un système dont le détenteur du processus est aussi celui du système est refusé
    Quand sa région d'hébergement change après la validation
    Alors il doit être revalidé

  @REQ-M7-002 @REQ-M7-042
  Scénario: La classe de risque déclarée ne peut pas sous-estimer le risque calculé
    Étant donné la fonction "M1.submission" de gravité 5
    Quand l'évaluation la déclare de risque "low"
    Alors l'évaluation est refusée
    Quand elle la déclare de risque "high"
    Alors l'effort de test exige des tests négatifs, des limites et un OQ manuel

  @REQ-M7-005 @REQ-M7-009 @REQ-M7-010 @REQ-M7-042
  Scénario: Un OQ manuel en échec ouvre une déviation et l'exécutant ne revoit pas son test
    Étant donné un script OQ manuel de migration des données antérieures
    Quand admin_system l'exécute en échec avec ses preuves
    Alors une déviation de source "validation" est ouverte
    Et l'exécutant ne peut pas revoir sa propre exécution
    Et une autre personne consigne la revue, sans modifier l'exécution
