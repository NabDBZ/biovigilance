# language: fr
# Tests d'acceptation M7 (spec §13) — bibliothèque de PNF et formation (lots M7-16, M7-17).
# Exécutables : sops-training.acceptance.test.ts (titres identiques). Données synthétiques.
Fonctionnalité: Bibliothèque de PNF et formation

  @REQ-M7-026
  Scénario: La bibliothèque des 49 PNF du §10.2 est chargée une seule fois
    Étant donné une bibliothèque de PNF vide
    Quand l'AQ charge le catalogue deux fois
    Alors les 49 PNF existent une seule fois, au statut "planned", liées à leurs modules

  @REQ-M7-026
  Scénario: Formation exigée avant la date d'effet d'une PNF
    Étant donné la PNF "PNF-PV-003" version 2 approuvée avec une date d'effet dans 10 jours
    Et la matrice qui exige cette PNF pour le rôle pv_specialist
    Quand la version est approuvée
    Alors chaque pv_specialist reçoit une attribution due au plus tard à la date d'effet
    Et, si l'option de blocage est active, un pv_specialist non formé ne peut pas soumettre un ICSR après la date d'effet

  @REQ-M7-026 @REQ-M7-019
  Scénario: L'attestation de formation est une signature "acknowledged" de la personne formée
    Étant donné une attribution de formation à un pv_specialist
    Quand une autre personne tente de l'attester
    Alors l'action est refusée
    Quand la personne formée l'atteste avec une signature "acknowledged"
    Alors l'attribution est "completed" et l'échéance M7_TRAINING_BEFORE_EFFECTIVE est respectée
